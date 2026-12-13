import nodemailer from "nodemailer";
import { plantillaCodigo } from "./plantillasCorreo.js";
import { transporteGmailApi } from "./gmail-api.js";

const errorPublico = () => Object.assign(
  new Error("El servicio de correo no está disponible. Vuelve a intentarlo en unos minutos."),
  { status: 503 }
);

export function diagnosticoCorreo(error) {
  if (error?.code === "CONFIG_TRANSPORTE") return "EMAIL_TRANSPORT debe ser smtp o gmail-api.";
  if (error?.code === "CONFIG_GMAIL_API") return "Revisa EMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET y GMAIL_REFRESH_TOKEN en el servidor.";
  if (error?.code === "GMAIL_OAUTH") return "Google rechazó el acceso OAuth. Revisa el cliente y renueva la autorización con el permiso gmail.send.";
  if (error?.code === "GMAIL_PERMISO") return "Comprueba que Gmail API esté habilitada, que EMAIL_USER sea la cuenta autorizada y que tenga permiso gmail.send.";
  if (error?.code === "GMAIL_RED") return "No se pudo conectar con los servicios de Google por HTTPS.";
  if (error?.code === "GMAIL_LIMITE") return "Google limitó las solicitudes. Espera antes de volver a intentarlo.";
  if (error?.code === "CONFIG_CORREO") return "Revisa EMAIL_USER y EMAIL_PASS en backend/.env. Usa los 16 caracteres de la contraseña de aplicación de Google.";
  if (error?.code === "EAUTH" || [534, 535].includes(error?.responseCode)) {
    return "Gmail rechazó el acceso. Comprueba la cuenta, su verificación en dos pasos y la contraseña de aplicación.";
  }
  if (["ETIMEDOUT", "ECONNECTION", "ECONNREFUSED", "ESOCKET", "EDNS", "ENOTFOUND", "EAI_AGAIN"].includes(error?.code)) {
    return "No se pudo conectar a Gmail. Comprueba la conexión a Internet y la salida SMTP segura por el puerto 465.";
  }
  return "Gmail no aceptó la operación. Revisa el estado del servicio, la dirección y los límites de envío.";
}

function transporte() {
  const modo = process.env.EMAIL_TRANSPORT?.trim() || "smtp";
  const user = process.env.EMAIL_USER?.trim();
  const valido = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(user || "");
  if (modo === "gmail-api") return { user, cliente: transporteGmailApi(valido ? user : null) };
  if (modo !== "smtp") throw Object.assign(new Error("Transporte desconocido."), { code: "CONFIG_TRANSPORTE" });
  // Google muestra la contraseña de aplicación en cuatro grupos de caracteres.
  const pass = process.env.EMAIL_PASS?.replace(/\s+/g, "");
  if (!valido || !/^[!-~]{16}$/.test(pass || "")) {
    throw Object.assign(new Error("Configuración incompleta."), { code: "CONFIG_CORREO" });
  }
  const cliente = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 18000,
    disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false,
  });
  return { user, cliente };
}

// Comprueba el acceso sin enviar ningún mensaje.
export async function verificarRemitente() {
  const { user, cliente } = transporte();
  await cliente.verify();
  return user;
}

// Antes de reservar un código, comprobamos al remitente para todos
// por igual. Las solicitudes concurrentes comparten una sola comprobación.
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
    const { user, cliente } = transporte();
    const resultado = await cliente.sendMail({
      ...plantillaCodigo({ tipo, nombre, pin }),
      from: { name: "Electronova", address: user },
      to: { address: correo },
    });
    if (!resultado?.accepted?.length) throw new Error("Rechazado");
  } catch (error) {
    // No imprimir errores del proveedor sin filtrar, correos, credenciales ni códigos.
    if (error?.code !== "EENVELOPE") repetirEn = 0;
    console.error("[Correo]", diagnosticoCorreo(error));
    throw errorPublico();
  }
}
