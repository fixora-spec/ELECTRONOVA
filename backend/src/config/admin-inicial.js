import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { Sesion } from "../models/Sesion.js";
import { loginUserSchema } from "../schemas/auth.schema.js";

const normalizar = correo => correo?.trim().toLowerCase();
const fallo = () => new Error("No se pudo confirmar la identidad del administrador inicial.");

// Proceso privado de arranque, sin ruta pública. Solo se puede personalizar la
// cuenta de instalación original y únicamente con su contraseña vigente.
export async function prepararAdministrador({
  ADMIN_EMAIL, ADMIN_PASS, ADMIN_NAME, ADMIN_MIGRAR_DESDE,
} = process.env) {
  await Promise.all([Administrador.init(), Usuario.init()]);
  const anterior = normalizar(ADMIN_MIGRAR_DESDE);
  const correo = normalizar(ADMIN_EMAIL);
  const nombre = ADMIN_NAME?.trim() || "Administrador";
  const cuentas = await Administrador.find({}).limit(2);
  if (cuentas.length && !anterior) return false;
  if (anterior) {
    if (cuentas.length !== 1) throw fallo();
    const cuenta = cuentas[0];
    // Nunca volver a escribir el hash, ni restaurar la contraseña de instalación.
    if (cuenta.correo === correo && cuenta.nombre === nombre) return false;
    if (anterior === correo || cuenta.correo !== anterior || cuenta.nombre !== "Administrador" ||
        cuenta.rol !== "ADMIN" || cuenta.versionAcceso !== 0) throw fallo();
  }
  if (!ADMIN_PASS || ADMIN_PASS.length < 12 || ADMIN_PASS.startsWith("$argon2") ||
      !loginUserSchema.safeParse({ correo, contraseña: ADMIN_PASS }).success ||
      nombre.length > 80 || /[\r\n]/.test(nombre)) {
    throw new Error("Comprueba los datos de la cuenta inicial.");
  }
  if (await Usuario.exists({ correo })) throw new Error("El administrador requiere un correo distinto al de un cliente.");
  if (anterior) {
    const cuenta = cuentas[0];
    if (!await cuenta.comparePassword(ADMIN_PASS)) throw fallo();
    const cambio = await Administrador.updateOne({
      _id: cuenta._id, correo: anterior, nombre: cuenta.nombre, rol: "ADMIN",
      contraseña: cuenta.contraseña, $or: [{ versionAcceso: 0 }, { versionAcceso: { $exists: false } }],
    }, {
      $set: { nombre, correo }, $inc: { versionAcceso: 1 },
    });
    if (cambio.modifiedCount !== 1) throw fallo();
    await Sesion.deleteMany({ userId: cuenta._id });
    if (!await Administrador.exists({ _id: cuenta._id, correo, nombre, rol: "ADMIN" })) throw fallo();
    console.log("[Servidor] Identidad del administrador actualizada y verificada.");
    return false;
  }
  try {
    await Administrador.create({ nombre, correo, contraseña: ADMIN_PASS, rol: "ADMIN" });
  } catch (err) {
    if (err.code === 11000 && await Administrador.exists({ correo })) return false;
    throw err;
  }
  return true;
}
