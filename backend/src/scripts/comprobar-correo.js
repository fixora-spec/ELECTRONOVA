import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { verificarRemitente, diagnosticoCorreo } from "../utils/email.util.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });
try {
  const remitente = await verificarRemitente();
  console.log("Gmail aceptó la conexión de " + remitente + ". No se envió ningún mensaje.");
  console.log("Para probar la entrega, solicita un código en el registro con un buzón propio disponible.");
} catch (error) {
  console.error(diagnosticoCorreo(error));
  process.exitCode = 1;
}
