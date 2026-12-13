import jwt from "jsonwebtoken";
import { createHmac } from "node:crypto";
import { obtenerSecretoJwt } from "../config/jwt.js";

const nombre = "consultaBloqueo";
const audiencia = "electronova-soporte-bloqueo";
const vigencia = 30 * 60;
const clave = () => createHmac("sha256", obtenerSecretoJwt()).update(audiencia).digest();
const opciones = () => ({
  path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
});

// El permiso solo sirve para el hilo del bloqueo vigente. Nunca crea una sesión
// de compra y se firma con una clave y una audiencia distintas de las de acceso.
export function emitirSoporte(res, clienteId, ciclo) {
  if (!clienteId || !Number.isInteger(ciclo)) return;
  const permiso = jwt.sign({ ciclo }, clave(), {
    algorithm: "HS256", subject: String(clienteId), audience: audiencia, expiresIn: vigencia,
  });
  res.set("Cache-Control", "private, no-store");
  res.cookie(nombre, permiso, { ...opciones(), maxAge: vigencia * 1000 });
}

export function limpiarSoporte(res) {
  res.clearCookie(nombre, opciones());
}

export function identidadSoporte(req) {
  try {
    const permiso = jwt.verify(req.cookies?.[nombre], clave(), { algorithms: ["HS256"], audience: audiencia });
    if (!/^[a-f0-9]{24}$/.test(permiso.sub) || !Number.isInteger(permiso.ciclo)) throw new Error();
    return { clienteId: permiso.sub, ciclo: permiso.ciclo };
  } catch {
    throw Object.assign(new Error("Vuelve a ingresar con tus credenciales para consultar el bloqueo."), { status: 401 });
  }
}
