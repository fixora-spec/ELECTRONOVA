import { readFileSync } from "node:fs";

const logo = readFileSync(new URL("../assets/logo-boleta.png", import.meta.url));
const logoCid = "logo-electronova@electronova";

const mensajes = {
  registro: {
    subject: "Confirma tu registro en Electronova",
    titulo: "Verifica tu correo",
    indicacion: "Para completar tu registro en Electronova, ingresa este código en la ventana donde estás creando tu cuenta.",
    aviso: "Si no solicitaste el registro, puedes ignorar este mensaje.",
  },
  recuperacion: {
    subject: "Recupera el acceso a tu cuenta de Electronova",
    titulo: "Restablece tu contraseña",
    indicacion: "Ingresa este código en la pantalla de recuperación de Electronova. Después podrás elegir una contraseña nueva.",
    aviso: "Si no solicitaste el cambio, ignora este mensaje. Tu contraseña sigue siendo la misma.",
  },
  contacto: {
    subject: "Confirma tu consulta en Electronova",
    titulo: "Envía tu consulta",
    indicacion: "Vuelve a Contacto e ingresa este código para enviar tu mensaje. Podrás ver la respuesta en Mis consultas al iniciar sesión.",
    aviso: "Si no escribiste esta consulta, puedes ignorar este mensaje.",
  },
};

function saludoSeguro(nombre) {
  if (typeof nombre !== "string") return "Hola";
  const limpio = nombre.trim().replace(/\s+/gu, " ");
  // Evita contenido HTML y direcciones que el lector de correo convertiría en enlaces.
  if (!/^\p{L}[\p{L}\p{M} '’\-]{0,79}$/u.test(limpio)) return "Hola";
  return `Hola, ${limpio}`;
}

export function plantillaCodigo({ tipo, nombre, pin }) {
  if (typeof tipo !== "string" || !Object.hasOwn(mensajes, tipo)) {
    throw new TypeError("Tipo de correo desconocido.");
  }
  if (typeof pin !== "string" || !/^[0-9]{10}$/.test(pin)) {
    throw new TypeError("Se necesita un código de diez dígitos.");
  }

  const { subject, titulo, indicacion, aviso } = mensajes[tipo];
  const saludo = saludoSeguro(nombre);
  const validez = "Válido por 10 minutos · Máximo 5 intentos";
  const seguridad = "Este código es de un solo uso. No lo compartas con nadie, ni siquiera con el equipo de Electronova.";
  const text = [saludo, indicacion, pin, validez, "Copia los 10 dígitos y pulsa Pegar código en la página.", seguridad, aviso, "Electronova"].join("\n\n");
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="format-detection" content="telephone=no">
  <title>${subject}</title>
  <style>
    .codigo a { color: inherit !important; text-decoration: none !important; }
    @media only screen and (max-width: 380px) {
      .contenido { padding: 22px 14px !important; }
      .codigo { font-size: 22px !important; letter-spacing: 1px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#eff4fb;color:#173554;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${titulo} con un código de un solo uso. Tienes 10 minutos.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eff4fb">
    <tr><td align="center" style="padding:20px 8px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:530px;background-color:#ffffff;border-radius:18px;table-layout:fixed">
        <tr><td align="center" style="padding:19px 12px;border-radius:18px 18px 0 0;background-color:#082d5d;border-bottom:4px solid #ffbf00">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="background-color:#fff;border-radius:10px;padding:6px 9px"><img src="cid:${logoCid}" alt="" width="28" height="36" style="display:block;border:0"></td>
            <td style="color:#fff;font-size:18px;letter-spacing:1px;font-weight:bold;padding-left:12px">ELECTRONOVA</td>
          </tr></table>
        </td></tr>
        <tr><td class="contenido" align="left" style="padding:28px 24px;overflow-wrap:anywhere">
          <h1 style="margin:0 0 18px;color:#082d5d;font-size:23px;line-height:1.25">${titulo}</h1>
          <p style="margin:0 0 6px;font-size:16px;line-height:1.5;font-weight:bold;word-break:break-word">${saludo}</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.55">${indicacion}</p>
          <div style="border-radius:12px;background-color:#f1f6fc;border:1px solid #d4e3f4;text-align:center;padding:17px 4px">
            <p style="margin:0 0 7px;color:#395d83;font-size:12px;letter-spacing:1.3px;font-weight:bold">TU CÓDIGO</p>
            <code class="codigo" dir="ltr" style="display:inline-block;white-space:nowrap;font:bold 26px/1.4 'Courier New',monospace;letter-spacing:2px;color:#082d5d;-webkit-user-select:all;user-select:all">${pin}</code>
            <p style="margin:8px 0 0;color:#395d83;font-size:13px;line-height:1.5">${validez}</p>
          </div>
          <p style="margin:16px 0 0;font-size:14px;line-height:1.5">Selecciona los 10 dígitos, cópialos y pégalos en la ventana de verificación.</p>
          <p style="margin:14px 0 0;font-size:14px;line-height:1.55">${seguridad}</p>
          <p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #dce5f1;color:#516984;font-size:13px;line-height:1.5">${aviso}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return {
    subject,
    text,
    html,
    attachments: [{
      filename: "logo-electronova.png",
      content: logo,
      contentType: "image/png",
      contentDisposition: "inline",
      cid: logoCid,
    }],
  };
}
