import { Schema, model } from "mongoose";

// Conserva el nombre de colección de las versiones anteriores. Cada finalidad
// utiliza su propio identificador HMAC. No se guardan direcciones ni códigos.
const esquema = new Schema({
  _id: String,
  tipo: { type: String, enum: ["registro", "recuperacion", "contacto"], required: true },
  solicitud: { type: String, required: true },
  firma: { type: String, select: false },
  creado: { type: Date, required: true },
  vence: { type: Date, required: true },
  intentos: { type: Number, min: 0, required: true },
  usado: { type: Boolean, required: true },
  permiso: { type: String, select: false },
}, { versionKey: false });

esquema.index({ vence: 1 }, { expireAfterSeconds: 0 });
export const CodigoContacto = model("CodigoContacto", esquema);
