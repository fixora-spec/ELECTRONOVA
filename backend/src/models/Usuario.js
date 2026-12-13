import { Schema, model } from "mongoose";
import { configurarPasswordSchema } from "./Administrador.js";

const Bloqueo = new Schema({
  fecha: { type: Date, required: true },
  administrador: { type: Schema.Types.ObjectId, required: true, ref: "Administrador" },
  motivo: { type: String, trim: true, required: true, minlength: 5, maxlength: 180 },
}, { _id: false });

// Se conserva cada decisión, incluido el bloqueo manual que se levanta.
const Desbloqueo = new Schema({
  fecha: { type: Date, required: true },
  administrador: { type: Schema.Types.ObjectId, required: true, ref: "Administrador" },
  oportunidades: { type: Number, enum: [1, 2, 3], required: true },
  faltasAcumuladas: { type: Number, min: 0, required: true },
  bloqueoManual: Bloqueo,
}, { _id: false });

// Esquema de Usuario
const UsuarioSchema = new Schema(
  {
    nombre: { type: String, required: true },
    nombres: { type: String },
    apellidos: { type: String },
    firstname: { type: String },
    lastname: { type: String },
    gender: { type: String },
    birthdate: { type: Date },
    correo: { type: String, required: true, unique: true },
    contraseña: { type: String, required: true },
    fotoPerfil: { type: String, select: false },
    bloqueoManual: { type: Bloqueo, select: false },
    desbloqueos: { type: [Desbloqueo], select: false, default: undefined },
    faltasLeidas: { type: [String], select: false, default: undefined },
    // Cantidad de faltas que agotaría el saldo tras una corrección.
    limiteFaltas: { type: Number, min: 0, select: false },
    retiroPendiente: { type: String, select: false },
    gestionHasta: { type: Date, select: false },
    rol: {
      type: String,
      enum: ["CLIENTE", "ADMINISTRATOR", "VENDEDOR", "usuario", "admin"],
      default: "CLIENTE",
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Normalización y seguridad
UsuarioSchema.pre("validate", function () {
  const n = this.nombres || this.firstname;
  const a = this.apellidos || this.lastname;
  if (!this.nombre && (n || a)) {
    this.nombre = [n, a].filter(Boolean).join(" ").trim() || "Usuario";
  }
});

configurarPasswordSchema(UsuarioSchema);

const Usuario = model("Usuario", UsuarioSchema);

export { Usuario };
