import { Schema, model } from "mongoose";

const DetallePedidoSchema = new Schema({
  idProducto: { type: String, required: true },
  nombre: { type: String, required: true },
  categoria: String,
  descripcionCorta: String,
  descripcionCompleta: String,
  caracteristicas: String,
  especificacionesTec: String,
  imagenPrincipal: String,
  cantidad: { type: Number, required: true },
  precioCentimos: { type: Number, required: true },
  subtotalCentimos: { type: Number, required: true },
}, { _id: false });

const PedidoSchema = new Schema({
  // La clave de la operación aprovecha el índice único de _id frente a reintentos.
  _id: { type: String, required: true },
  codigo: { type: String, unique: true, required: true, immutable: true },
  items: { type: [DetallePedidoSchema], required: true, immutable: true },
  totalCentimos: { type: Number, required: true, immutable: true },
  fecha: { type: Date, default: Date.now, immutable: true },
  boletaPdf: { type: Buffer, immutable: true, select: false },
  huellaPdf: { type: String, immutable: true },
  huellaPdfAnterior: { type: String, immutable: true },
  fechaAceptacion: Date,
  intentosEnvioPdf: { type: Number, default: 0 },
  notificacion: {
    type: String,
    enum: ["borrador", "enviando_pdf", "por_notificar", "pendiente", "enviado", "manual", "fallido"],
    default: "borrador",
  },
}, { versionKey: false });

PedidoSchema.index({ fecha: -1, _id: -1 });

export const Pedido = model("Pedido", PedidoSchema);
