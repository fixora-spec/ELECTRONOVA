import { randomBytes } from "node:crypto";

let claveDesarrollo;

export function obtenerSecretoJwt() {
  const configurada = process.env.JWT_SECRET;
  if (configurada?.trim()) return configurada;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta configurar JWT_SECRET en el servidor.");
  }
  // En desarrollo sin .env, la clave dura hasta el siguiente reinicio del servidor.
  claveDesarrollo ??= randomBytes(32).toString("base64url");
  return claveDesarrollo;
}
