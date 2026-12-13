import { Schema, model } from "mongoose";

const turno = new Schema({
  autor: { type: String, enum: ["cliente", "admin"], required: true },
  mensaje: { type: String, required: true, maxlength: 1200 },
  fecha: { type: Date, required: true },
  imagen: String,
  administrador: { type: Schema.Types.ObjectId, ref: "Administrador" },
}, { _id: false });

const consulta = new Schema({
  codigo: { type: String, required: true, unique: true },
  tipo: { type: String, enum: ["contacto", "bloqueo"], required: true },
  clienteId: { type: Schema.Types.ObjectId, ref: "Usuario" },
  ciclo: { type: Number, min: 0 },
  huella: { type: String, select: false, unique: true, sparse: true },
  nombre: { type: String, required: true },
  correo: { type: String, required: true },
  telefono: { type: String, default: "" },
  motivo: { type: String, required: true },
  estado: { type: String, enum: ["pendiente", "respondido", "cerrado"], default: "pendiente" },
  verificado: Boolean,
  fecha: { type: Date, required: true },
  actualizado: { type: Date, required: true },
  version: { type: Number, default: 1 },
  sinLeer: { type: Boolean, default: false },
  resumen: String,
  conFoto: Boolean,
  bytesFotos: { type: Number, default: 0 },
  conversacion: { type: [turno], select: false, required: true },
}, { versionKey: false });

consulta.index({ clienteId: 1, ciclo: 1 }, { unique: true, partialFilterExpression: { tipo: "bloqueo" } });
consulta.index({ clienteId: 1, actualizado: -1 });
consulta.index({ clienteId: 1, sinLeer: 1 });
consulta.index({ estado: 1, actualizado: -1 });
consulta.index({ actualizado: -1 });
export const Consulta = model("Consulta", consulta);
