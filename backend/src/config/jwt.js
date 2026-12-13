import { randomBytes } from "node:crypto";

let claveDesarrollo;

export function obtenerSecretoJwt() {
  const configurada = process.env.JWT_SECRET;
  if (configurada?.trim() && (process.env.NODE_ENV !== "production" || configurada.trim().length >= 32)) return configurada;
  if (process.env.NODE_ENV === "production") {
    throw new Error("En producción configura un JWT_SECRET privado de al menos 32 caracteres.");
  }
  // En desarrollo sin .env, la clave dura hasta el siguiente reinicio del servidor.
  claveDesarrollo ??= randomBytes(32).toString("base64url");
  return claveDesarrollo;
}
