import nodemailer from "nodemailer";
import { plantillaCodigo } from "./plantillasCorreo.js";

const errorPublico = () => Object.assign(
  new Error("El servicio de correo no está disponible. Vuelve a intentarlo en unos minutos."),
  { status: 503 }
);

export function diagnosticoCorreo(error) {
  if (error?.code === "CONFIG_CORREO") return "Revisa EMAIL_USER y EMAIL_PASS en backend/.env. Usa los 16 caracteres de la contraseña de aplicación de Google.";
  if (error?.code === "EAUTH" || [534, 535].includes(error?.responseCode)) {
    return "Gmail rechazó el acceso. Comprueba la cuenta, su verificación en dos pasos y la contraseña de aplicación.";
  }
  if (["ETIMEDOUT", "ECONNECTION", "ECONNREFUSED", "ESOCKET", "EDNS", "ENOTFOUND", "EAI_AGAIN"].includes(error?.code)) {
    return "No se pudo conectar a Gmail. Comprueba la conexión a Internet y la salida SMTP segura por el puerto 465.";
  }
  return "Gmail no aceptó la operación. Revisa el estado del servicio, la dirección y los límites de envío.";
}

function configuracion() {
  const user = process.env.EMAIL_USER?.trim();
  // Google muestra la contraseña de aplicación en cuatro grupos de caracteres.
  const pass = process.env.EMAIL_PASS?.replace(/\s+/g, "");
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(user || "") || !/^[!-~]{16}$/.test(pass || "")) {
    throw Object.assign(new Error("Configuración incompleta."), { code: "CONFIG_CORREO" });
  }
  return { user, pass };
}

function transporte(auth) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth,
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 18000,
    disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false,
  });
}

// Comprueba el acceso sin enviar ningún mensaje.
export async function verificarRemitente() {
  const auth = configuracion();
  await transporte(auth).verify();
  return auth.user;
}

// Antes de reservar un código, comprobamos al remitente para todos
// por igual. Las solicitudes concurrentes comparten una sola comprobación SMTP.
let comprobacion;
let repetirEn = 0;
export async function comprobarServicioCorreo() {
  if (!comprobacion || Date.now() >= repetirEn) {
    repetirEn = Infinity;
    comprobacion = verificarRemitente().then(() => {
      repetirEn = Date.now() + 120000;
    }, error => {
      repetirEn = Date.now() + 15000;
      console.error("[Correo]", diagnosticoCorreo(error));
      throw errorPublico();
    });
  }
  await comprobacion;
}

export async function enviarCodigo({ correo, tipo, nombre, pin }) {
  try {
    const auth = configuracion();
    const resultado = await transporte(auth).sendMail({
      ...plantillaCodigo({ tipo, nombre, pin }),
      from: { name: "Electronova", address: auth.user },
      to: { address: correo },
    });
    if (!resultado?.accepted?.length) throw new Error("Rechazado");
  } catch (error) {
    // No imprimir errores SMTP sin filtrar, correos, credenciales ni códigos.
    if (error?.code !== "EENVELOPE") repetirEn = 0;
    console.error("[Correo]", diagnosticoCorreo(error));
    throw errorPublico();
  }
}
