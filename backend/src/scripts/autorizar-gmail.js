import { createHash, randomBytes } from "node:crypto";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const permiso = "https://www.googleapis.com/auth/gmail.send";
const proyecto = fileURLToPath(new URL("../../../", import.meta.url));
class ErrorConfiguracion extends Error {}

async function leerCliente(ruta) {
  const archivo = await realpath(ruta);
  const ubicacion = relative(await realpath(proyecto), archivo);
  if (!isAbsolute(ubicacion) && !ubicacion.startsWith(".." + sep)) {
    throw new ErrorConfiguracion("Mueve el JSON a una carpeta privada fuera de ELECTRONOVA.");
  }
  const datos = JSON.parse((await readFile(archivo, "utf8")).replace(/^\uFEFF/, ""));
  const { client_id, client_secret } = datos?.installed || {};
  if (typeof client_id !== "string" || !/^[\w-]+\.apps\.googleusercontent\.com$/.test(client_id) ||
      typeof client_secret !== "string" || !/^[\w.-]+$/.test(client_secret)) {
    throw new ErrorConfiguracion("Usa el JSON de un cliente OAuth de tipo Aplicación de escritorio.");
  }
  return { client_id, client_secret, salida: join(dirname(archivo), "electronova-railway.env") };
}

async function solicitarCodigo(clientId, correo, verificador, mostrar) {
  const state = randomBytes(32).toString("base64url");
  const servidor = createServer();
  const codigo = Promise.withResolvers();
  let temporizador;
  try {
    await new Promise((resolve, reject) => {
      servidor.once("error", reject);
      servidor.listen(0, "127.0.0.1", resolve);
    });
    const host = "127.0.0.1:" + servidor.address().port;
    const redirectUri = "http://" + host + "/";
    const autorizacion = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    autorizacion.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: "code",
      scope: permiso, access_type: "offline", prompt: "consent", login_hint: correo, state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verificador).digest("base64url"),
    });
    servidor.on("request", (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Connection", "close");
      if (req.method !== "GET" || req.headers.host !== host) return res.writeHead(400).end();
      if (req.url === "/iniciar") return res.writeHead(302, { Location: autorizacion.href }).end();
      if (!req.url.startsWith("/?")) return res.writeHead(404).end();
      const parametros = new URLSearchParams(req.url.slice(2));
      if (parametros.getAll("state").length !== 1 || parametros.get("state") !== state) {
        return res.writeHead(403).end("Solicitud no válida.");
      }
      if (parametros.has("error") || parametros.getAll("code").length !== 1 || !parametros.get("code")) {
        res.writeHead(400).end("Autorización cancelada. Vuelve a PowerShell.");
        codigo.reject(new ErrorConfiguracion("Google no autorizó el envío. Revisa la cuenta y el permiso solicitado."));
        return;
      }
      res.end("Respuesta recibida. Cierra esta pestaña y revisa el resultado en PowerShell.");
      codigo.resolve(parametros.get("code"));
    });
    temporizador = setTimeout(() => codigo.reject(new ErrorConfiguracion(
      "Pasaron cinco minutos. Vuelve a ejecutar el comando."
    )), 300000);
    // Nunca mostrar la URL de Google con el estado, el desafío PKCE ni el correo.
    mostrar("Abre este enlace en el navegador de esta computadora", redirectUri + "iniciar");
    return { code: await codigo.promise, redirect_uri: redirectUri };
  } finally {
    clearTimeout(temporizador);
    servidor.close();
    servidor.closeAllConnections();
  }
}

export async function autorizarGmail(ruta, correo, mostrar = console.log) {
  if (!ruta || typeof correo !== "string" || !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(correo)) {
    throw new ErrorConfiguracion("Uso: node backend/src/scripts/autorizar-gmail.js RUTA_JSON CORREO_REMITENTE");
  }
  const { client_id, client_secret, salida } = await leerCliente(ruta);
  await lstat(salida).then(() => {
    throw new ErrorConfiguracion("El archivo de variables ya existe. Consérvalo aparte y vuelve a intentarlo.");
  }, error => {
    if (error.code !== "ENOENT") throw error;
  });
  const code_verifier = randomBytes(48).toString("base64url");
  const { code, redirect_uri } = await solicitarCodigo(client_id, correo, code_verifier, mostrar);
  const respuesta = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      client_id, client_secret, code_verifier, code, redirect_uri, grant_type: "authorization_code",
    }),
  });
  if (!respuesta.ok) throw new ErrorConfiguracion("Google no aceptó el código. Repite la autorización con el JSON correcto.");
  const { refresh_token, scope } = await respuesta.json();
  if (scope !== permiso || typeof refresh_token !== "string" || !/^[\w./~+=-]+$/.test(refresh_token)) {
    throw new ErrorConfiguracion("Se necesita autorización sin conexión y sólo el permiso gmail.send. Usa un cliente exclusivo.");
  }
  const variables = [
    "EMAIL_TRANSPORT=gmail-api", "EMAIL_USER=" + correo, "GMAIL_CLIENT_ID=" + client_id,
    "GMAIL_CLIENT_SECRET=" + client_secret, "GMAIL_REFRESH_TOKEN=" + refresh_token,
  ];
  await writeFile(salida, variables.join("\n") + "\n", { mode: 0o600, flag: "wx" });
  mostrar("Se creó electronova-railway.env junto al JSON. Guárdalo en privado. No se envió ningún correo.");
}

if (import.meta.main) {
  try {
    await autorizarGmail(process.argv[2], process.argv[3]);
  } catch (error) {
    if (error instanceof ErrorConfiguracion) console.error(error.message);
    else if (error.code === "EEXIST") console.error("El archivo de variables ya existe. Consérvalo aparte y vuelve a intentarlo.");
    else console.error("No se completó la autorización. Comprueba el archivo JSON, los permisos y la conexión con Google.");
    process.exitCode = 1;
  }
}
