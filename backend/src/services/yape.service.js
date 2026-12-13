import { readFile } from "node:fs/promises";
import sharp from "sharp";
import jsQR from "jsqr";
import { CobroYape } from "../models/CobroYape.js";

let inicial;
async function cargarImagen(bytes) {
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" });
    const meta = await image.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format) || meta.pages > 1 || bytes.length > 2097152) throw new Error();
    const { data, info } = await image.rotate().resize(1200, 1500, { fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const payload = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
    // QR estático peruano, sin monto. La identidad del titular se comprueba en Yape.
    if (!payload?.startsWith("000201") || !/6304[0-9a-f]{4}$/i.test(payload)) throw new Error();
    let crc = 0xffff;
    for (const byte of Buffer.from(payload.slice(0, -4))) {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
    }
    if (crc !== parseInt(payload.slice(-4), 16)) throw new Error();
    const fields = {};
    for (let i = 0; i < payload.length;) {
      const n = Number(payload.slice(i + 2, i + 4));
      if (!Number.isInteger(n) || n <= 0 || i + 4 + n > payload.length) throw new Error();
      fields[payload.slice(i, i + 2)] = payload.slice(i + 4, i + 4 + n);
      i += 4 + n;
    }
    if (fields["54"] || fields["53"] !== "604" || fields["58"] !== "PE" || fields["01"] === "12") throw new Error();
    // Solo se guarda una imagen sin metadatos, nunca el payload decodificado.
    const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
    if (png.length > 2097152) throw new Error();
    return "data:image/png;base64," + png.toString("base64");
  } catch {
    throw Object.assign(new Error("Sube el QR personal original de Yape, sin monto y de hasta 2 MB."), { status: 400 });
  }
}

async function local() {
  const titular = process.env.YAPE_TITULAR?.trim();
  if (!titular) return null;
  try {
    const bytes = await readFile(new URL("../../privado/yape.png", import.meta.url));
    return { titular, qr: await cargarImagen(bytes) };
  } catch {
    console.warn("[Yape] Revisa el QR inicial o configúralo desde Pedidos en el panel.");
    return null;
  }
}

export async function consultaYape() {
  const configurado = await CobroYape.findById("actual").select("titular qr -_id").lean();
  if (configurado) return configurado;
  inicial ??= local();
  return inicial;
}

export async function configurarYape(archivo, titular, administrador) {
  const qr = await cargarImagen(archivo);
  await CobroYape.updateOne({ _id: "actual" }, {
    $set: { titular, qr, fecha: new Date(), administrador },
  }, { upsert: true });
  return { titular, qr };
}
