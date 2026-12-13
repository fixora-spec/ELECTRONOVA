import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { loginUserSchema } from "../schemas/auth.schema.js";

// Solo durante el arranque. No hay endpoint de instalación ni se cambia una clave existente.
export async function prepararAdministrador({ ADMIN_EMAIL, ADMIN_PASS } = process.env) {
  await Promise.all([Administrador.init(), Usuario.init()]);
  if (await Administrador.exists({})) return false;
  const correo = ADMIN_EMAIL?.trim().toLowerCase();
  if (!ADMIN_PASS || ADMIN_PASS.length < 12 || ADMIN_PASS.startsWith("$argon2") ||
      !loginUserSchema.safeParse({ correo, contraseña: ADMIN_PASS }).success) {
    throw new Error("Configura ADMIN_EMAIL y ADMIN_PASS para el alta inicial.");
  }
  if (await Usuario.exists({ correo })) throw new Error("El administrador requiere un correo distinto al de un cliente.");
  try {
    await Administrador.create({ nombre: "Administrador", correo, contraseña: ADMIN_PASS, rol: "ADMIN" });
  } catch (err) {
    if (err.code === 11000 && await Administrador.exists({ correo })) return false;
    throw err;
  }
  return true;
}
