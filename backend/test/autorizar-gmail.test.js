import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { autorizarGmail } from "../src/scripts/autorizar-gmail.js";

const remitente = "tienda@example.test";
const cliente = { client_id: "prueba.apps.googleusercontent.com", client_secret: "secreto-ficticio" };
const permiso = "https://www.googleapis.com/auth/gmail.send";
const navegador = globalThis.fetch;

async function preparar(t, datos = { installed: cliente }) {
  const carpeta = await mkdtemp(join(tmpdir(), "electronova-oauth-"));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const json = join(carpeta, "cliente.json");
  await writeFile(json, JSON.stringify(datos));
  return { json, salida: join(carpeta, "electronova-railway.env") };
}

async function iniciar(t, tokens) {
  const { json, salida } = await preparar(t);
  const peticiones = t.mock.method(globalThis, "fetch", async () => Response.json(tokens));
  const mensajes = [];
  const enlace = Promise.withResolvers();
  const resultado = autorizarGmail(json, remitente, (...args) => {
    mensajes.push(args.join(" "));
    enlace.resolve(args[1]);
  });
  resultado.catch(enlace.reject);
  const url = await enlace.promise;
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/iniciar$/);
  const redireccion = await navegador(url, { redirect: "manual" });
  const google = new URL(redireccion.headers.get("location"));
  assert.equal(google.origin + google.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const params = google.searchParams;
  const retorno = params.get("redirect_uri");
  assert.equal(retorno + "iniciar", url);
  const responder = datos => navegador(retorno + "?" + new URLSearchParams({ state: params.get("state"), ...datos }));
  return { mensajes, salida, peticiones, params, responder, resultado };
}

test("El cliente de escritorio usa PKCE, estado y un único permiso con retorno local", async t => {
  const flujo = await iniciar(t, { scope: permiso, refresh_token: "1//renovacion-ficticia", access_token: "temporal" });
  const { params, responder, peticiones } = flujo;
  assert.equal(params.get("scope"), permiso);
  assert.equal(params.get("login_hint"), remitente);
  assert.equal(params.get("access_type"), "offline");
  assert.equal(params.get("prompt"), "consent");
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(params.has("client_secret"), false);
  assert.ok(params.get("state").length >= 32);
  const rechazo = await responder({ code: "falso", state: "incorrecto" });
  assert.equal(rechazo.status, 403);
  assert.equal(peticiones.mock.callCount(), 0);
  const confirmacion = await responder({ code: "codigo-ficticio" });
  assert.equal(confirmacion.status, 200);
  await flujo.resultado;
  assert.equal(peticiones.mock.callCount(), 1);
  const [url, opciones] = peticiones.mock.calls[0].arguments;
  assert.equal(url, "https://oauth2.googleapis.com/token");
  assert.equal(opciones.method, "POST");
  assert.equal(opciones.redirect, "error");
  const { code_verifier, ...datos } = Object.fromEntries(opciones.body);
  assert.equal(createHash("sha256").update(code_verifier).digest("base64url"), params.get("code_challenge"));
  assert.deepEqual(datos, {
    ...cliente, code: "codigo-ficticio", grant_type: "authorization_code", redirect_uri: params.get("redirect_uri"),
  });
  const variables = await readFile(flujo.salida, "utf8");
  assert.equal(variables, [
    "EMAIL_TRANSPORT=gmail-api", "EMAIL_USER=" + remitente, "GMAIL_CLIENT_ID=" + cliente.client_id,
    "GMAIL_CLIENT_SECRET=" + cliente.client_secret, "GMAIL_REFRESH_TOKEN=1//renovacion-ficticia", "",
  ].join("\n"));
  if (process.platform !== "win32") assert.equal((await stat(flujo.salida)).mode & 0o777, 0o600);
  const visible = flujo.mensajes.join("\n") + await confirmacion.text();
  for (const dato of [cliente.client_secret, params.get("state"), code_verifier, "renovacion-ficticia", "codigo-ficticio"]) {
    assert.ok(!visible.includes(dato));
  }
});

test("Cancelar el permiso no genera archivos ni canjea códigos", async t => {
  const flujo = await iniciar(t, {});
  const rechazo = assert.rejects(flujo.resultado, /no autorizó/);
  assert.equal((await flujo.responder({ error: "access_denied" })).status, 400);
  await rechazo;
  assert.equal(flujo.peticiones.mock.callCount(), 0);
  await assert.rejects(stat(flujo.salida), { code: "ENOENT" });
});

test("Un token sin permiso de envío exclusivo no se guarda", async t => {
  const flujo = await iniciar(t, { scope: permiso + " openid", refresh_token: "ficticio" });
  const rechazo = assert.rejects(flujo.resultado, /gmail.send/);
  await flujo.responder({ code: "codigo-ficticio" });
  await rechazo;
  await assert.rejects(stat(flujo.salida), { code: "ENOENT" });
});

test("Rechaza JSON de aplicación web, rutas internas y sobrescritura de secretos", async t => {
  const { json, salida } = await preparar(t, { web: cliente });
  await assert.rejects(autorizarGmail(json, remitente), /escritorio/);
  await assert.rejects(autorizarGmail(import.meta.filename, remitente), /fuera de ELECTRONOVA/);
  await writeFile(json, JSON.stringify({ installed: cliente }));
  await writeFile(salida, "anterior");
  await assert.rejects(autorizarGmail(json, remitente), /ya existe/);
  assert.equal(await readFile(salida, "utf8"), "anterior");
});
