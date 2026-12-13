import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { encryptPDF } from "@pdfsmaller/pdf-encrypt";
import { PDFDocument, PDFString, PageSizes, StandardFonts, rgb } from "pdf-lib";

const rutaLogo = new URL("../assets/logo-boleta.png", import.meta.url);
const [ancho, alto] = PageSizes.A4;
const margen = 40;
const derecha = ancho - margen;
const finalTabla = alto - 108;
const azul = rgb(0.03, 0.16, 0.33);
const tinta = rgb(0.10, 0.16, 0.21);
const gris = rgb(0.28, 0.36, 0.42);
const regla = rgb(0.80, 0.85, 0.88);
const celeste = rgb(0.89, 0.94, 0.96);
const amarillo = rgb(1, 0.75, 0.04);
const importes = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const fechaLima = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Las fuentes estándar cubren nombres en español, medidas en mm² y símbolos eléctricos
// como Ω. Un signo fuera de las fuentes conserva su código Unicode en la representación.
function tipografia(normal, negrita, simbolos) {
  const latinos = new Set(normal.getCharacterSet());
  const griegos = new Set(simbolos.getCharacterSet());
  function tramos(texto, fuente) {
    const segmentos = [];
    for (const caracter of texto) {
      const codigo = caracter.codePointAt(0);
      const f = latinos.has(codigo) ? fuente : griegos.has(codigo) ? simbolos : normal;
      let letra = caracter;
      if (!latinos.has(codigo) && !griegos.has(codigo)) {
        const compatible = caracter.normalize("NFKC");
        letra = [...compatible].every((c) => latinos.has(c.codePointAt(0)))
          ? compatible : `[U+${codigo.toString(16).toUpperCase()}]`;
      }
      const ultimo = segmentos.at(-1);
      if (ultimo?.fuente === f) ultimo.texto += letra;
      else segmentos.push({ fuente: f, texto: letra });
    }
    return segmentos;
  }
  const medir = (texto, tam, fuente = normal) => tramos(texto, fuente).reduce(
    (total, s) => total + s.fuente.widthOfTextAtSize(s.texto, tam), 0);
  function escribir(pagina, texto, x, fila, tam, fuente = normal, color = tinta) {
    for (const s of tramos(texto, fuente)) {
      pagina.drawText(s.texto, { x, y: alto - fila, size: tam, font: s.fuente, color });
      x += s.fuente.widthOfTextAtSize(s.texto, tam);
    }
  }
  return { normal, negrita, medir, escribir };
}

function dividirLineas(valor, anchoMaximo, medir) {
  const palabras = String(valor || "").normalize("NFC").replace(/[\x00-\x1f\x7f]/g, " ").trim().split(/\s+/u);
  const lineas = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidata = actual ? actual + " " + palabra : palabra;
    if (medir(candidata) <= anchoMaximo) {
      actual = candidata;
      continue;
    }
    if (actual) lineas.push(actual);
    actual = "";
    // También corta referencias técnicas largas que no tienen espacios.
    for (const letra of palabra) {
      if (actual && medir(actual + letra) > anchoMaximo) {
        lineas.push(actual);
        actual = "";
      }
      actual += letra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function fondo(pagina, x, fila, w, h, color) {
  pagina.drawRectangle({ x, y: alto - fila - h, width: w, height: h, color });
}
function separador(pagina, fila) {
  pagina.drawLine({ start: { x: margen, y: alto - fila }, end: { x: derecha, y: alto - fila }, thickness: 0.6, color: regla });
}

export async function protegerBoletaPdf(bytes) {
  // Una contraseña de permisos distinta por documento. La lectura no requiere clave.
  const protegido = await encryptPDF(bytes, "", {
    algorithm: "AES-256",
    ownerPassword: randomBytes(32).toString("hex"),
    allowModifying: false,
    allowAnnotating: false,
    allowFillingForms: false,
    allowAssembly: false,
    allowCopying: false,
    allowExtraction: true,
    allowPrinting: true,
    allowHighQualityPrint: true,
  });
  return Buffer.from(protegido);
}

export async function generarBoletaPdf(ficha) {
  if (ficha.estado !== "pagado" || !ficha.pago?.fecha) throw new Error("Pago pendiente.");
  const fecha = new Date(ficha.pago.fecha);
  const prueba = ficha.cobro?.prueba === true;
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle("Boleta de pedido " + ficha.codigo);
  pdf.setAuthor("ELECTRONOVA");
  pdf.setCreator("ELECTRONOVA");
  pdf.setCreationDate(fecha);
  pdf.setModificationDate(fecha);
  const [normal, negrita, simbolos, logo] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedFont(StandardFonts.Symbol), readFile(rutaLogo).then((bytes) => pdf.embedPng(bytes)),
  ]);
  const { medir, escribir } = tipografia(normal, negrita, simbolos);
  const totalUnidades = ficha.items.reduce((suma, item) => suma + item.cantidad, 0);
  let pagina;
  let fila;
  function alineado(texto, borde, altura, tam = 10, fuente = normal, color = tinta, limite = ancho) {
    const medida = medir(texto, tam, fuente);
    const escala = medida > limite ? limite / medida : 1;
    escribir(pagina, texto, borde - medida * escala, altura, tam * escala, fuente, color);
  }
  function cabecera(primera) {
    pagina = pdf.addPage(PageSizes.A4);
    pagina.drawImage(logo, { x: margen, y: alto - 86, width: 36, height: 47 });
    escribir(pagina, "ELECTRONOVA", margen + 46, 59, 19, negrita, azul);
    escribir(pagina, "Materiales eléctricos", margen + 47, 76, 9.5, normal, gris);
    alineado("BOLETA DE PEDIDO", derecha, 58, 18, negrita, azul);
    alineado(prueba ? "PRUEBA · SIN COBRO REAL · NO DESPACHAR" : "PAGO CONFIRMADO · NO ES COMPROBANTE FISCAL",
      derecha, 78, 8.5, negrita, prueba ? rgb(.73, .15, .08) : gris);
    fondo(pagina, margen, 100, derecha - margen, 1, regla);
    fondo(pagina, margen, 99.5, 57, 2.5, amarillo);
    if (primera) {
      fondo(pagina, margen, 125, derecha - margen, 23, celeste);
      escribir(pagina, "Datos del pedido", margen + 10, 141, 10, negrita, azul);
      escribir(pagina, "Código de pedido", margen + 10, 169, 9, normal, gris);
      escribir(pagina, ficha.codigo, margen + 10, 188, 10, negrita);
      escribir(pagina, "Pago confirmado · Hora de Lima", 353, 169, 9, normal, gris);
      escribir(pagina, fechaLima.format(fecha), 353, 188, 10, negrita);
      fila = 213;
      const imprimirDato = (titulo, valor) => {
        const lineas = dividirLineas(valor, derecha - margen - 108, t => medir(t, 9));
        escribir(pagina, titulo, margen + 10, fila, 9, negrita, azul);
        for (const linea of lineas) {
          escribir(pagina, linea, margen + 103, fila, 9, normal, tinta);
          fila += 13;
        }
        fila += 4;
      };
      imprimirDato("Cliente", ficha.cliente.nombre);
      imprimirDato("Operación", "Yape  /  " + ficha.pago.referencia);
      const { nombreContacto, telefono, contactos = [], tipo, direccion, distrito, provincia } = ficha.entrega;
      imprimirDato("Contacto", [nombreContacto, telefono].filter(Boolean).join(" · "));
      contactos.forEach((c, i) => imprimirDato("Alternativo " + (i + 1), c.nombre + " · " + c.telefono));
      const mismaZona = distrito && provincia && !distrito.localeCompare(provincia, "es", { sensitivity: "base" });
      imprimirDato("Entrega", tipo === "envio" ?
        [direccion, distrito, !mismaZona && provincia].filter(Boolean).join(", ") : "Recojo en tienda");
      if (ficha.entrega.referencia) imprimirDato("Referencia", ficha.entrega.referencia);
      fila += 8;
    } else {
      escribir(pagina, "Pedido " + ficha.codigo, margen, 123, 9, normal, gris);
      fila = 142;
    }
    fondo(pagina, margen, fila, derecha - margen, 26, azul);
    escribir(pagina, "Producto", margen + 10, fila + 17, 9, negrita, rgb(1, 1, 1));
    alineado("Cant.", 339, fila + 17, 9, negrita, rgb(1, 1, 1));
    alineado("P. unitario", 434, fila + 17, 9, negrita, rgb(1, 1, 1));
    alineado("Importe", derecha - 12, fila + 17, 9, negrita, rgb(1, 1, 1));
    fila += 26;
  }
  cabecera(true);
  for (const item of ficha.items) {
    const anchoNombre = 255;
    const nombres = dividirLineas(item.nombre, anchoNombre, (t) => medir(t, 10, negrita));
    const categorias = dividirLineas(item.categoria, anchoNombre, (t) => medir(t, 8.5));
    const lineas = [...nombres.map((texto) => ({ texto, nombre: true })),
      ...categorias.map((texto) => ({ texto, nombre: false }))];
    if (!lineas.length) lineas.push({ texto: item.idProducto, nombre: true });
    // Mueve filas normales enteras a la página siguiente. Las excepcionales continúan
    // en tantas páginas como requieran, cobrando sus unidades e importe una sola vez.
    if (fila + Math.min(lineas.length, 6) * 14 + 16 > finalTabla) cabecera(false);
    let indice = 0;
    while (indice < lineas.length) {
      const caben = Math.floor((finalTabla - fila - 16) / 14);
      if (caben < 1) { cabecera(false); continue; }
      const n = Math.min(caben, lineas.length - indice);
      if (indice === 0) {
        alineado(String(item.cantidad), 339, fila + 19);
        alineado("S/ " + importes.format(item.precio), 434, fila + 19, 10, normal, tinta, 87);
        alineado("S/ " + importes.format(item.subtotal), derecha - 12, fila + 19, 10, negrita, tinta, 99);
      }
      for (let i = 0; i < n; i++) {
        const l = lineas[indice + i];
        escribir(pagina, l.texto, margen + 10, fila + 19 + i * 14, l.nombre ? 10 : 8.5,
          l.nombre ? negrita : normal, l.nombre ? tinta : gris);
      }
      fila += n * 14 + 16;
      indice += n;
      if (indice < lineas.length) cabecera(false);
    }
    separador(pagina, fila);
  }
  fila += 14;
  fondo(pagina, margen, fila, derecha - margen, 39, celeste);
  escribir(pagina, totalUnidades + (totalUnidades === 1 ? " unidad" : " unidades"), margen + 10, fila + 24, 10, normal, gris);
  escribir(pagina, "TOTAL", 307, fila + 25, 11, negrita, azul);
  alineado("S/ " + importes.format(ficha.total), derecha - 12, fila + 26, 16, negrita, azul, 183);

  let enlaceConsulta;
  if (ficha.urlRecibo && URL.canParse(ficha.urlRecibo)) {
    const url = new URL(ficha.urlRecibo);
    if (["https:", "http:"].includes(url.protocol)) enlaceConsulta = url.href;
  }
  const paginas = pdf.getPages();
  paginas.forEach((hoja, index) => {
    pagina = hoja;
    separador(hoja, alto - 44);
    escribir(hoja, "ELECTRONOVA", margen, alto - 28, 8, negrita, gris);
    if (enlaceConsulta) {
      const x = margen + 86;
      const etiqueta = "Consultar pedido";
      const fin = x + medir(etiqueta, 8);
      escribir(hoja, etiqueta, x, alto - 28, 8, normal, azul);
      hoja.drawLine({ start: { x, y: 26 }, end: { x: fin, y: 26 }, thickness: 0.4, color: azul });
      const enlace = pdf.context.obj({
        Type: "Annot", Subtype: "Link", Rect: [x - 1, 25, fin + 1, 37], Border: [0, 0, 0],
        A: { S: "URI", URI: PDFString.of(enlaceConsulta) },
      });
      hoja.node.addAnnot(pdf.context.register(enlace));
    }
    alineado(`Página ${index + 1} de ${paginas.length}`, derecha, alto - 28, 8, normal, gris);
  });
  return protegerBoletaPdf(await pdf.save());
}
