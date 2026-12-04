import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { loginUserSchema } from "../schemas/auth.schema.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

class ErrorDePrueba extends Error {}

async function prepararAdminLocal() {
  const correo = process.env.ADMIN_TEST_EMAIL?.trim().toLowerCase();
  const contraseña = process.env.ADMIN_TEST_PASS;
  if (!loginUserSchema.safeParse({ correo, contraseña }).success || contraseña.startsWith("$argon2")) {
    throw new ErrorDePrueba("Define ADMIN_TEST_EMAIL y ADMIN_TEST_PASS en backend/.env. Usa un correo válido y una contraseña de 5 a 30 caracteres.");
  }

  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/electronova";
  const url = URL.canParse(uri) ? new URL(uri) : null;
  if (url?.protocol !== "mongodb:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new ErrorDePrueba("admin:local requiere una MONGODB_URI local en backend/.env. Comprueba también si PowerShell tiene una MONGODB_URI distinta.");
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 7000, directConnection: true });
  } catch {
    throw new ErrorDePrueba("No se pudo conectar al MongoDB local. Inicia mongod y comprueba MONGODB_URI en backend/.env.");
  }

  await Administrador.init();
  const cliente = await Usuario.exists({ correo });
  if (cliente) {
    throw new ErrorDePrueba("El correo ya pertenece a un cliente. Elige otro ADMIN_TEST_EMAIL en backend/.env y vuelve a ejecutar admin:local.");
  }
  let admin = await Administrador.findOne({ correo });
  if (!admin) {
    try {
      await Administrador.create({ nombre: "Administrador de pruebas", correo, contraseña });
      console.log("Administrador de pruebas creado. Inicia sesión con ADMIN_TEST_EMAIL y ADMIN_TEST_PASS de backend/.env.");
      return;
    } catch (error) {
      if (error.code !== 11000) throw error;
      admin = await Administrador.findOne({ correo });
    }
  }
  if (!admin || !["ADMIN", "ADMINISTRADOR", "ADMINISTRATOR"].includes(String(admin.rol).toUpperCase()) || !await admin.comparePassword(contraseña)) {
    throw new ErrorDePrueba("Ya existe otra cuenta con ese correo o una contraseña distinta. Para crear una cuenta de pruebas separada, elige otro ADMIN_TEST_EMAIL en backend/.env y vuelve a ejecutar admin:local.");
  }
  console.log("Acceso de administrador verificado. Inicia sesión con ADMIN_TEST_EMAIL y ADMIN_TEST_PASS de backend/.env.");
}

try {
  await prepararAdminLocal();
} catch (error) {
  console.error(error instanceof ErrorDePrueba ? error.message : "No se pudo preparar el administrador de pruebas. Comprueba los permisos de acceso a tu MongoDB local.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
