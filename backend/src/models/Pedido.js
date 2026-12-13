import { Schema, model } from "mongoose";

const Detalle = new Schema({
  idProducto: { type: String, required: true },
  nombre: { type: String, required: true },
  categoria: String, descripcionCorta: String, descripcionCompleta: String,
  caracteristicas: String, especificacionesTec: String, imagenPrincipal: String,
  cantidad: { type: Number, required: true },
  precioCentimos: { type: Number, required: true },
  subtotalCentimos: { type: Number, required: true },
}, { _id: false });

const esquema = new Schema({
  _id: { type: String, required: true },
  codigo: { type: String, unique: true, required: true, immutable: true },
  cliente: {
    id: { type: String, required: true, immutable: true },
    nombre: String, correo: String,
  },
  entrega: {
    tipo: String, telefono: String, nombreContacto: String,
    contactos: { type: [new Schema({ nombre: String, telefono: String }, { _id: false })], default: undefined },
    direccion: String, distrito: String, provincia: String, referencia: String, fotoReferencia: String,
  },
  items: { type: [Detalle], required: true, immutable: true },
  totalCentimos: { type: Number, required: true, immutable: true },
  fecha: { type: Date, default: Date.now, immutable: true },
  metodo: { type: String, enum: ["yape"], immutable: true, required: true },
  estado: { type: String, required: true, enum: ["pendiente", "revision", "pagado", "anulado"] },
  // Cuentas que ya consultaron el estado actual del pedido.
  lectores: { type: [String], default: undefined },
  // Tras la limpieza total queda un registro mínimo de prevención de duplicados.
  eliminado: Boolean,
  cobro: { titular: String, qr: String },
  pago: {
    operacion: String, fechaReporte: Date, fecha: Date, referencia: String,
    verificadoPor: String, motivo: String, captura: String,
    huellaReferencia: { type: String, select: false },
    // Correlativo histórico por cliente. El desbloqueo no reutiliza los números anteriores.
    falta: Boolean, numeroFalta: { type: Number, min: 1 }, fechaAnulacion: Date,
  },
  boletaPdf: { type: Buffer, select: false },
  huellaPdf: String,
}, { versionKey: false });

esquema.index({ fecha: -1, _id: -1 });
esquema.index({ "cliente.id": 1, fecha: -1 });
esquema.index({ "cliente.id": 1, estado: 1 });
esquema.index({ estado: 1, fecha: -1 });
esquema.index({ "cliente.id": 1, "pago.fechaAnulacion": -1 }, { partialFilterExpression: { "pago.falta": true } });
// Si dos operadores actúan a la vez, un mismo cliente no consume dos veces la misma oportunidad.
esquema.index({ "cliente.id": 1, "pago.numeroFalta": 1 }, {
  unique: true, partialFilterExpression: { "pago.numeroFalta": { $type: "number" } },
});
// Una referencia ya conciliada no se puede usar para emitir otra boleta.
esquema.index({ metodo: 1, "pago.referencia": 1 }, {
  unique: true, partialFilterExpression: { "pago.referencia": { $type: "string" } },
});
// Al eliminar, la referencia legible desaparece. Una segunda clave única
// conserva la exclusión incluso si se intenta conciliar a la vez que se limpia.
esquema.index({ "pago.huellaReferencia": 1 }, {
  unique: true, partialFilterExpression: { "pago.huellaReferencia": { $type: "string" } },
});
export const Pedido = model("Pedido", esquema);
