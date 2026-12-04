import { obtenerWhatsAppPedidos } from "../config/whatsapp.js";

function configuracionEnvioPdf() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const emisor = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const plantilla = process.env.WHATSAPP_TEMPLATE_DOCUMENT_NAME?.trim();
  const destino = obtenerWhatsAppPedidos();
  const idioma = process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "es";
  const version = process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v25.0";
  if (!token || !/^\d+$/.test(emisor || "") || !/^[a-z0-9_]+$/.test(plantilla || "") ||
      !/^v[1-9]\d*\.\d+$/.test(version) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(idioma) || !destino) {
    return null;
  }
  return { token, emisor, plantilla, destino, idioma, version };
}

export function modoEnvioWhatsApp() {
  return configuracionEnvioPdf() ? "empresa" : "manual";
}

export function urlReciboPedido(codigo) {
  const base = process.env.WHATSAPP_PEDIDOS_WEB_URL || process.env.FRONTEND_URL;
  if (!base) return "";
  try {
    const url = new URL(base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return new URL(`/pedido/${encodeURIComponent(codigo)}`, url.origin).href;
  } catch {
    return "";
  }
}

// La API puede estar publicada en un dominio o prefijo distinto del sitio web.
export function urlPdfPedido(codigo) {
  const base = process.env.WHATSAPP_PEDIDOS_API_URL?.trim();
  if (!base) return undefined;
  try {
    const url = new URL(base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return undefined;
    url.pathname = url.pathname.replace(/\/+$/, "") + `/pedidos/${encodeURIComponent(codigo)}/pdf`;
    url.searchParams.set("descargar", "1");
    return url.href;
  } catch {
    return undefined;
  }
}

async function subirBoleta(base, token, pdf, nombreArchivo) {
  const formulario = new FormData();
  formulario.set("messaging_product", "whatsapp");
  formulario.set("file", new Blob([pdf], { type: "application/pdf" }), nombreArchivo);
  try {
    const respuesta = await fetch(`${base}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formulario,
      signal: AbortSignal.timeout(20000),
    });
    if (respuesta.ok) {
      const datos = await respuesta.json();
      if (typeof datos.id === "string" && datos.id.length > 0) return datos.id;
    }
    console.warn("[Pedidos] Falló la carga del PDF en WhatsApp. HTTP", respuesta.status);
  } catch {
    console.warn("[Pedidos] No se pudo completar la carga del PDF en WhatsApp.");
  }
  return null;
}

export async function notificarPedido(pedido, pdf) {
  const configuracion = configuracionEnvioPdf();
  if (!configuracion) return "manual";
  const { token, emisor, plantilla, destino, idioma, version } = configuracion;

  if (!(pdf instanceof Uint8Array) || pdf.byteLength < 5 || Buffer.from(pdf.buffer, pdf.byteOffset, 5).toString("ascii") !== "%PDF-") {
    console.warn("[Pedidos] La boleta PDF no está disponible para su envío.");
    return "fallido";
  }
  const base = `https://graph.facebook.com/${version}/${emisor}`;
  const nombreArchivo = `Boleta-ELECTRONOVA-${pedido.codigo}.pdf`;
  const mediaId = await subirBoleta(base, token, pdf, nombreArchivo);
  if (!mediaId) return "fallido";

  const mensaje = {
    messaging_product: "whatsapp",
    to: destino,
    type: "template",
    template: {
      name: plantilla,
      language: { code: idioma },
      components: [
        {
          type: "header",
          parameters: [{ type: "document", document: { id: mediaId, filename: nombreArchivo } }],
        },
      ],
    },
  };

  try {
    const respuesta = await fetch(`${base}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(mensaje),
      signal: AbortSignal.timeout(10000),
    });
    if (!respuesta.ok) {
      console.warn("[Pedidos] WhatsApp respondió con HTTP", respuesta.status);
      return respuesta.status >= 500 || respuesta.status === 408 ? "pendiente" : "fallido";
    }
    const resultado = await respuesta.json();
    return resultado?.messages?.[0]?.id ? "enviado" : "pendiente";
  } catch {
    // Tras un corte de red Meta puede haber recibido el aviso. Evitar un segundo envío.
    return "pendiente";
  }
}
