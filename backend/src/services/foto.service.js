import sharp from "sharp";

const MiB = 1024 * 1024;
const usos = {
  perfil: { max: 5, lado: 512, salida: 0.35 },
  referencia: { max: 5, lado: 1920, salida: 1.5 },
  mensaje: { max: 5, lado: 1700, salida: 1.1 },
  captura: { max: 2, lado: 2400, salida: 1.6 },
};
const invalida = mensaje => Object.assign(new Error(mensaje), { status: 400 });

// Los adjuntos son privados y se guardan ya decodificados y recodificados, sin
// nombres de archivo ni metadatos GPS. Nunca se evalúan URLs externas o SVG.
export async function normalizarFoto(valor, uso) {
  const { max, lado, salida } = usos[uso];
  const formato = typeof valor === "string" && /^data:image\/(jpeg|png|webp);base64,/.exec(valor);
  const mensaje = "Selecciona una imagen JPG, PNG o WebP de menos de " + max + " MB.";
  if (!formato || valor.length > 32 + Math.ceil(max * MiB / 3) * 4) throw invalida(mensaje);
  const base64 = valor.slice(formato[0].length);
  if (!base64 || base64.length % 4 || /[^a-zA-Z0-9+/=]/.test(base64)) throw invalida(mensaje);
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length >= max * MiB || bytes.toString("base64") !== base64) throw invalida(mensaje);
  try {
    const foto = sharp(bytes, { limitInputPixels: 36_000_000, failOn: "warning" });
    const meta = await foto.metadata();
    if (meta.format !== formato[1] || meta.pages > 1 || !meta.height || !meta.width) throw invalida(mensaje);
    const salidaJpg = foto.rotate().resize(lado, lado, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).toColourspace("srgb");
    for (const quality of [89, 75, 60]) {
      const normal = await salidaJpg.clone().jpeg({ quality, mozjpeg: false }).toBuffer();
      if (normal.length < salida * MiB) return "data:image/jpeg;base64," + normal.toString("base64");
    }
  } catch {
    throw invalida("No se pudo leer la foto. Usa una imagen JPG, PNG o WebP estática y de hasta 36 megapíxeles.");
  }
  throw invalida("La foto tiene demasiada resolución. Prueba con una versión más pequeña.");
}
