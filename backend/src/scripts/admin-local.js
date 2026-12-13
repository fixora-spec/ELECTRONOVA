import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { loginUserSchema } from "../schemas/auth.schema.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

class ErrorDeInstalacion extends Error {}

async function prepararAdminLocal() {
  if (process.env.NODE_ENV === "production") throw new ErrorDeInstalacion("El alta local solo se admite fuera de producción.");
  const correo = (process.env.ADMIN_EMAIL ?? process.env.ADMIN_TEST_EMAIL)?.trim().toLowerCase();
  const contraseña = process.env.ADMIN_PASS ?? process.env.ADMIN_TEST_PASS;
  if (!loginUserSchema.safeParse({ correo, contraseña }).success || contraseña.startsWith("$argon2")) {
    throw new ErrorDeInstalacion("Configura ADMIN_EMAIL y ADMIN_PASS en backend/.env con el correo y la contraseña del administrador.");
  }

  const uri = process.env.MONGODB_URI;
  const url = URL.canParse(uri) ? new URL(uri) : null;
  if (url?.protocol !== "mongodb:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new ErrorDeInstalacion("admin:local requiere una MONGODB_URI local en backend/.env. Comprueba también si PowerShell tiene una MONGODB_URI distinta.");
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 7000, directConnection: true });
  } catch (error) {
    if (error.code === 18 || error.cause?.code === 18) {
      throw new ErrorDeInstalacion("MongoDB rechazó el acceso. Revisa el usuario, la clave y authSource en tu configuración local. No compartas la URI.");
    }
    const destino = `${url.hostname}:${url.port || "27017"}`;
    const ayuda = process.platform === "win32"
      ? "En CMD ejecuta sc.exe query MongoDB. Si ves STOPPED, abre CMD como administrador y ejecuta net start MongoDB. Si ves 1060, consulta la sección de Windows del README."
      : "Comprueba que mongod esté en ejecución y escuchando en esa dirección.";
    throw new ErrorDeInstalacion(`No se pudo conectar a MongoDB en ${destino}.\n${ayuda}\nRevisa MONGODB_URI en backend/.env y en tu terminal antes de volver a ejecutar el comando.`);
  }

  // El alta inicial nunca modifica cuentas existentes ni carga datos de muestra.
  await Promise.all([Administrador.init(), Usuario.init()]);
  if (await Usuario.exists({ correo })) {
    throw new ErrorDeInstalacion("Ese correo pertenece a un cliente. Elige otra dirección para el administrador.");
  }
  let cuenta = await Administrador.findOne({ correo });
  if (!cuenta) {
    if (await Administrador.exists({})) {
      throw new ErrorDeInstalacion("Ya existe un administrador. Revisa ADMIN_EMAIL o inicia la aplicación con npm run dev:local.");
    }
    if (contraseña.length < 12) throw new ErrorDeInstalacion("Usa una contraseña de 12 a 30 caracteres para el primer administrador.");
    try {
      await Administrador.create({ nombre: "Administrador", correo, contraseña, rol: "ADMIN" });
      console.log("Administrador creado. Ya puedes añadir categorías y productos desde el panel.");
      return;
    } catch (error) {
      if (error.code !== 11000) throw error;
      cuenta = await Administrador.findOne({ correo });
    }
  }
  if (!cuenta || !["ADMIN", "ADMINISTRADOR", "ADMINISTRATOR"].includes(String(cuenta.rol).toUpperCase())
      || !await cuenta.comparePassword(contraseña)) {
    throw new ErrorDeInstalacion("Las credenciales no coinciden. Revisa ADMIN_EMAIL y ADMIN_PASS en backend/.env.");
  }
  console.log("Administrador verificado. Se conserva el catálogo existente.");
}

try {
  await prepararAdminLocal();
} catch (error) {
  console.error(error instanceof ErrorDeInstalacion ? error.message : "No se pudieron preparar las cuentas de prueba. Comprueba los permisos de acceso a tu MongoDB local.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
