import nodemailer from "nodemailer";

const fallo = code => Object.assign(new Error("Operación de correo no disponible."), { code });

// Los errores de Google pueden incluir datos del buzón. Sólo se propaga una categoría.
async function post(url, headers, body, codigoError) {
  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw fallo("GMAIL_RED");
  }
  if (!respuesta.ok) {
    await respuesta.body?.cancel().catch(() => {});
    if (respuesta.status === 429) throw fallo("GMAIL_LIMITE");
    if (respuesta.status >= 500) throw fallo("GMAIL_SERVICIO");
    if (respuesta.status === 401) throw fallo("GMAIL_OAUTH");
    throw fallo(codigoError);
  }
  try {
    return await respuesta.json();
  } catch {
    throw fallo("GMAIL_SERVICIO");
  }
}

// La caché sólo vive en memoria y comparte las renovaciones simultáneas.
let cache;
async function obtenerAcceso(config) {
  if (!cache || Date.now() >= cache.vence ||
      Object.keys(config).some(k => config[k] !== cache.config[k])) {
    const entrada = { config, vence: Infinity };
    entrada.peticion = renovar(entrada);
    cache = entrada;
  }
  return cache.peticion;
}

async function renovar(entrada) {
  const { clientId, clientSecret, refreshToken } = entrada.config;
  try {
    const datos = await post("https://oauth2.googleapis.com/token",
      { "Content-Type": "application/x-www-form-urlencoded" },
      new URLSearchParams({
        client_id: clientId, client_secret: clientSecret,
        grant_type: "refresh_token", refresh_token: refreshToken,
      }), "GMAIL_OAUTH");
    if (typeof datos?.access_token !== "string" || !datos.access_token ||
        (datos.scope != null && !datos.scope.split(" ").includes("https://www.googleapis.com/auth/gmail.send"))) {
      throw fallo("GMAIL_OAUTH");
    }
    const duracion = Number.isFinite(datos.expires_in) ? datos.expires_in : 0;
    entrada.vence = Date.now() + Math.max(0, duracion - 60) * 1000;
    return datos.access_token;
  } catch (error) {
    entrada.vence = 0;
    throw error;
  }
}

export function transporteGmailApi(user) {
  const config = {
    user,
    clientId: process.env.GMAIL_CLIENT_ID?.trim(),
    clientSecret: process.env.GMAIL_CLIENT_SECRET?.trim(),
    refreshToken: process.env.GMAIL_REFRESH_TOKEN?.trim(),
  };
  if (!Object.values(config).every(Boolean)) throw fallo("CONFIG_GMAIL_API");

  return {
    async verify() {
      await obtenerAcceso(config);
    },
    async sendMail(mensaje) {
      // Nodemailer compone el MIME completo en memoria, incluido el logo, sin abrir SMTP.
      const mime = nodemailer.createTransport({
        streamTransport: true, buffer: true, newline: "windows",
        disableFileAccess: true, disableUrlAccess: true,
      });
      const { message } = await mime.sendMail(mensaje);
      const token = await obtenerAcceso(config);
      const url = "https://gmail.googleapis.com/gmail/v1/users/" + encodeURIComponent(user) + "/messages/send";
      try {
        const resultado = await post(url,
          { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          JSON.stringify({ raw: message.toString("base64url") }), "GMAIL_PERMISO");
        if (!resultado?.id) throw fallo("GMAIL_SERVICIO");
        return { accepted: [mensaje.to.address] };
      } catch (error) {
        // Si se revocó el token, renovar en la siguiente solicitud. Nunca repetir un envío.
        if (error.code === "GMAIL_OAUTH") cache = undefined;
        throw error;
      }
    },
  };
}
