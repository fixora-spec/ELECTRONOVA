import mongoose from "mongoose";
import { isIPv4 } from "node:net";
import { setTimeout as esperar } from "node:timers/promises";
import { Pedido } from "./models/Pedido.js";
import { Consulta } from "./models/Consulta.js";
import { CodigoContacto } from "./models/CodigoContacto.js";
import { app } from "./app.js";
import { connectDB, direccionMongo } from "./config/db.js";
import { prepararAdministrador } from "./config/admin-inicial.js";
import { obtenerSecretoJwt } from "./config/jwt.js";

const produccion = process.env.NODE_ENV === "production";
const puerto = Number(process.env.PORT) || 3000;
const host = process.argv.includes("--local") ? "127.0.0.1" : "0.0.0.0";
obtenerSecretoJwt();
let preparado = false;
app.locals.disponible = () => preparado && mongoose.connection.readyState === 1;

async function preparar() {
  await connectDB();
  try {
    await Promise.all([Pedido.createIndexes(), Consulta.createIndexes(), CodigoContacto.createIndexes()]);
    if (produccion && await prepararAdministrador()) console.log("[Servidor] Primer administrador creado.");
  } catch {
    throw new Error("Revisa los permisos de MongoDB y la configuración inicial del administrador.");
  }
  preparado = true;
  console.log("[Servidor] Tienda lista.");
}

// Opción de instalación para registrar únicamente la IPv4 de salida en Atlas.
// No se envían a este servicio ni la URI ni las credenciales de la tienda.
async function comprobarSalida() {
  if (process.env.DIAGNOSTICO_IP !== "1") return;
  try {
    const respuesta = await fetch("https://api.ipify.org", {
      signal: AbortSignal.timeout(4500), redirect: "error",
    });
    const ip = (await respuesta.text()).trim();
    if (respuesta.ok && isIPv4(ip)) return console.log("[Atlas] IPv4 de salida actual", ip);
  } catch { /* El diagnóstico es opcional. */ }
  console.warn("[Atlas] No se pudo comprobar la IP de salida.");
}

async function prepararProduccion() {
  void comprobarSalida();
  if (!direccionMongo()) {
    console.log("[Servidor] Falta configurar la conexión a MongoDB.");
    return;
  }
  for (let intento = 0; ; intento++) {
    try {
      return await preparar();
    } catch (error) {
      console.error("[Servidor]", error.message);
      if (mongoose.connection.readyState === 1) return;
      await esperar(Math.min(60000, 5000 * (2 ** intento)));
    }
  }
}

if (!produccion) await preparar();
const server = app.listen(puerto, host, () => {
  console.log(`[Servidor] ELECTRONOVA en el puerto ${puerto}.`);
  if (produccion) void prepararProduccion();
});

function cerrar() {
  server.close(() => mongoose.disconnect().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
}
process.once("SIGINT", cerrar);
process.once("SIGTERM", cerrar);
