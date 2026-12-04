import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { generarBoletaPdf, protegerBoletaPdf } from "./boletaPdf.service.js";
import { Pedido } from "../models/Pedido.js";
import { Producto } from "../models/Producto.js";
import { modoEnvioWhatsApp, notificarPedido, urlPdfPedido, urlReciboPedido } from "./whatsapp.service.js";

const errorPedido = (status, message, code) => Object.assign(new Error(message), { status, code });

const centimos = (precio) => {
  // Mueve el punto decimal antes de redondear, también para importes como 10.075.
  const [mantisa, exponente = "0"] = String(precio).split("e");
  const valor = Math.round(Number(mantisa + "e" + (Number(exponente) + 2)));
  if (!Number.isFinite(precio) || precio < 0 || !Number.isSafeInteger(valor)) {
    throw errorPedido(409, "Un producto tiene un precio inválido. Actualiza el carrito.");
  }
  return valor;
};

const imagenDelPedido = async (ubicacion) => {
  if (!ubicacion) return "";
  if (/^https?:\/\//i.test(ubicacion)) return ubicacion;
  // Conserva una miniatura de la foto local sin duplicar un archivo grande por pedido.
  const prefijo = "data:image/jpeg;base64,";
  if (!ubicacion.startsWith(prefijo)) return "";
  try {
    const bytes = Buffer.from(ubicacion.slice(prefijo.length), "base64");
    const miniatura = await sharp(bytes).resize(150, 150, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 70 }).toBuffer();
    return prefijo + miniatura.toString("base64");
  } catch {
    return "";
  }
};

const capturarCatalogo = async (solicitud) => {
  const productos = await Producto.find({
    _id: { $in: solicitud.map((item) => item.idProducto) },
    estado: { $ne: false },
  }).populate("idCategoria", "nombre")
    .populate({ path: "imagenes", select: "ubicacion idProducto", perDocumentLimit: 1, options: { sort: { _id: 1 } } })
    .lean();
  const porId = new Map(productos.map((producto) => [String(producto._id), producto]));
  const precios = solicitud.map(({ idProducto }) => {
    const producto = porId.get(idProducto);
    if (!producto) throw errorPedido(409, "Un producto fue retirado o está agotado. Revisa el carrito.");
    return centimos(producto.precio);
  });
  const cambioPrecio = solicitud.some(({ precioVisto }, index) =>
    precioVisto !== undefined && centimos(precioVisto) !== precios[index]);
  if (cambioPrecio) {
    throw Object.assign(errorPedido(409, "Actualizamos los precios del carrito. Revisa el nuevo total y confirma el pedido."), {
      code: "PRECIO_ACTUALIZADO",
      precios: solicitud.map(({ idProducto }, index) => ({ idProducto, precio: precios[index] / 100 })),
    });
  }
  const items = [];
  let totalCentimos = 0;
  for (const [index, { idProducto, cantidad }] of solicitud.entries()) {
    const producto = porId.get(idProducto);
    const precioCentimos = precios[index];
    const subtotalCentimos = precioCentimos * cantidad;
    totalCentimos += subtotalCentimos;
    if (!Number.isSafeInteger(totalCentimos)) throw errorPedido(400, "El importe del pedido supera el máximo.");
    items.push({
      idProducto, cantidad, precioCentimos, subtotalCentimos,
      nombre: producto.nombre,
      categoria: producto.idCategoria?.nombre || "",
      descripcionCorta: producto.descripcionCorta || "",
      descripcionCompleta: producto.descripcionCompleta || "",
      caracteristicas: producto.caracteristicas || "",
      especificacionesTec: producto.especificacionesTec || "",
      imagenPrincipal: await imagenDelPedido(producto.imagenes?.[0]?.ubicacion),
    });
  }
  return { items, totalCentimos };
};

const fichaPublica = (pedido) => ({
  codigo: pedido.codigo,
  urlRecibo: urlReciboPedido(pedido.codigo),
  urlPdf: urlPdfPedido(pedido.codigo),
  huellaPdf: pedido.huellaPdf,
  huellaPdfAnterior: pedido.huellaPdfAnterior,
  fecha: pedido.fecha,
  fechaAceptacion: pedido.fechaAceptacion,
  boletaAnterior: pedido.notificacion !== "borrador" && !pedido.fechaAceptacion,
  modoEnvio: pedido.notificacion === "borrador" ? modoEnvioWhatsApp() : undefined,
  envioEnCurso: pedido.notificacion === "enviando_pdf",
  notificacion: ["enviando_pdf", "por_notificar"].includes(pedido.notificacion) ? "pendiente" : pedido.notificacion,
  items: pedido.items.map(({ precioCentimos, subtotalCentimos, ...detalle }) => ({
    ...detalle, precio: precioCentimos / 100, subtotal: subtotalCentimos / 100,
  })),
  total: pedido.totalCentimos / 100,
});

// Mongoose devuelve Buffer en documentos y el tipo Binary de BSON con lean().
const leerBoletaGuardada = (boletaPdf) =>
  boletaPdf instanceof Uint8Array ? Buffer.from(boletaPdf) : Buffer.from(boletaPdf.value());

const huellaPdf = (pdf) => createHash("sha256").update(pdf).digest("hex");

async function boletaProtegida(pedido) {
  if (pedido.huellaPdf) return leerBoletaGuardada(pedido.boletaPdf);

  const anterior = pedido.boletaPdf && leerBoletaGuardada(pedido.boletaPdf);
  const pdf = anterior ? await protegerBoletaPdf(anterior) : await generarBoletaPdf(fichaPublica(pedido));
  const datos = { boletaPdf: pdf, huellaPdf: huellaPdf(pdf) };
  if (anterior) datos.huellaPdfAnterior = huellaPdf(anterior);

  // Única migración de estos campos inmutables. El filtro evita que dos peticiones
  // guarden distintas versiones cifradas del mismo documento.
  const actualizacion = await Pedido.collection.updateOne({ _id: pedido._id, huellaPdf: null }, { $set: datos });
  const guardado = actualizacion.modifiedCount ? datos : await Pedido.findById(pedido._id).select("+boletaPdf").lean();
  if (!guardado?.huellaPdf || !guardado.boletaPdf) throw errorPedido(500, "No se pudo recuperar la boleta protegida.");
  pedido.huellaPdf = guardado.huellaPdf;
  pedido.huellaPdfAnterior = guardado.huellaPdfAnterior;
  return leerBoletaGuardada(guardado.boletaPdf);
}

const normalizarClave = (clave) => clave.toLowerCase().replaceAll("-", "");

const crear = async ({ claveSolicitud, items }) => {
  const clave = normalizarClave(claveSolicitud);
  let pedido = await Pedido.findById(clave).lean();
  if (!pedido) {
    const datos = await capturarCatalogo(items);
    const borrador = {
      _id: clave, codigo: randomBytes(16).toString("hex"), ...datos,
      fecha: new Date(), notificacion: "borrador",
    };
    const pdf = await generarBoletaPdf(fichaPublica(borrador));
    // Reservar margen para las claves y los tipos del documento BSON (límite de 16 MiB).
    if (Buffer.byteLength(JSON.stringify(datos.items)) + pdf.length > 15 * 1024 * 1024) {
      throw errorPedido(400, "La boleta es demasiado grande. Divide los productos en dos pedidos.");
    }
    try {
      pedido = (await Pedido.create({ ...borrador, boletaPdf: pdf, huellaPdf: huellaPdf(pdf) })).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      pedido = await Pedido.findById(clave).lean();
      if (!pedido) throw error;
    }
  }
  // Reutilizar una clave permite recuperar exactamente el carrito que se confirmó.
  const cantidades = new Map(pedido.items.map((item) => [item.idProducto, item.cantidad]));
  if (cantidades.size !== items.length || items.some((item) => cantidades.get(item.idProducto) !== item.cantidad)) {
    throw errorPedido(409, "Esta solicitud ya corresponde a otro carrito. Actualiza la página.");
  }
  return fichaPublica(pedido);
};

const obtener = async (codigo) => {
  const pedido = await Pedido.findOne({ codigo }).lean();
  if (!pedido) throw errorPedido(404, "No se encontró el pedido.");
  return fichaPublica(pedido);
};

const recientes = async () => {
  const pedidos = await Pedido.find({}, { _id: 0, codigo: 1, fecha: 1, totalCentimos: 1 })
    .sort({ fecha: -1, _id: -1 }).limit(12).lean();
  return pedidos.map(({ codigo, fecha, totalCentimos }) => ({ codigo, fecha, total: totalCentimos / 100 }));
};

const obtenerPdf = async (codigo) => {
  const pedido = await Pedido.findOne({ codigo }).select("+boletaPdf").lean();
  if (!pedido) throw errorPedido(404, "No se encontró el pedido.");
  return boletaProtegida(pedido);
};

const errorConfiguracionPdf = () => errorPedido(503,
  "La tienda debe configurar WhatsApp Business para enviar el PDF. Tu boleta sigue disponible.", "WHATSAPP_PDF_NO_CONFIGURADO");

const errorEnvioEnCurso = () => errorPedido(409,
  "Ya se inició el envío de esta boleta. Consulta su estado antes de volver a intentarlo.", "ENVIO_PDF_EN_CURSO");

const aceptar = async (codigo, claveSolicitud) => {
  const filtro = { codigo, _id: normalizarClave(claveSolicitud) };
  const pedido = await Pedido.findOne(filtro).select("+boletaPdf").lean();
  if (!pedido) throw errorPedido(404, "No se encontró una boleta de este carrito.");
  if (pedido.notificacion === "enviando_pdf") throw errorEnvioEnCurso();
  if (pedido.notificacion !== "borrador") {
    if (pedido.fechaAceptacion && ["enviado", "pendiente"].includes(pedido.notificacion)) return fichaPublica(pedido);
    throw errorPedido(409, "Este pedido ya fue registrado con anterioridad.", "PEDIDO_YA_REGISTRADO");
  }
  if (modoEnvioWhatsApp() !== "empresa") throw errorConfiguracionPdf();
  const pdf = await boletaProtegida(pedido);
  const fechaAceptacion = new Date();
  const intento = (pedido.intentosEnvioPdf ?? 0) + 1;
  // Una petición retrasada no puede ocupar un borrador que ya volvió de otro intento.
  const reclamo = await Pedido.updateOne({
    ...filtro, notificacion: "borrador", intentosEnvioPdf: pedido.intentosEnvioPdf ?? null,
  }, { $set: { notificacion: "enviando_pdf", fechaAceptacion, intentosEnvioPdf: intento } });
  if (!reclamo.modifiedCount) throw errorEnvioEnCurso();
  pedido.fechaAceptacion = fechaAceptacion;
  pedido.notificacion = "enviando_pdf";

  let estado;
  try {
    estado = await notificarPedido(fichaPublica(pedido), pdf);
  } catch {
    // Tras un corte durante /messages, Meta pudo haber recibido el documento.
    console.warn("[Pedidos] No se pudo confirmar el envío del PDF.");
    estado = "pendiente";
  }
  const intentoActual = { ...filtro, notificacion: "enviando_pdf", intentosEnvioPdf: intento };
  if (estado === "fallido" || estado === "manual") {
    // El proveedor no recibió un mensaje o lo rechazó de forma explícita.
    await Pedido.updateOne(intentoActual, { $set: { notificacion: "borrador" }, $unset: { fechaAceptacion: 1 } });
    if (estado === "manual") throw errorConfiguracionPdf();
    throw errorPedido(502, "WhatsApp no aceptó el PDF. La boleta está guardada y puedes volver a intentarlo.", "WHATSAPP_PDF_RECHAZADO");
  }
  pedido.notificacion = estado === "enviado" ? "enviado" : "pendiente";
  await Pedido.updateOne(intentoActual, { $set: { notificacion: pedido.notificacion } });
  return fichaPublica(pedido);
};

export const pedidosService = { crear, obtener, recientes, obtenerPdf, aceptar };
