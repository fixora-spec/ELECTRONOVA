import test from "node:test";
import assert from "node:assert/strict";
import { verificarRemitente, enviarCodigo } from "../src/utils/email.util.js";

const tokenUrl = "https://oauth2.googleapis.com/token";
const acceso = { access_token: "acceso-ficticio", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send" };
const codigo = { correo: "persona@example.test", tipo: "registro", nombre: "Sofía", pin: "0000123456" };

function simular(t, respuesta) {
  const original = process.env;
  process.env = {
    EMAIL_TRANSPORT: "gmail-api", EMAIL_USER: "tienda@example.test",
    GMAIL_CLIENT_ID: "cliente-ficticio", GMAIL_CLIENT_SECRET: "secreto-ficticio",
    GMAIL_REFRESH_TOKEN: "renovacion-" + t.name,
  };
  t.after(() => { process.env = original; });
  return t.mock.method(globalThis, "fetch", respuesta);
}

test("La verificación OAuth no envía correos y los tres trámites comparten el acceso", async t => {
  const envio = simular(t, async url => Response.json(url === tokenUrl ? acceso : { id: "123" }));
  const remitentes = await Promise.all([verificarRemitente(), verificarRemitente()]);
  assert.deepEqual(remitentes, [process.env.EMAIL_USER, process.env.EMAIL_USER]);
  assert.equal(envio.mock.callCount(), 1);
  const [url, opciones] = envio.mock.calls[0].arguments;
  assert.equal(url, tokenUrl);
  assert.equal(opciones.method, "POST");
  assert.equal(opciones.redirect, "error");
  assert.deepEqual(Object.fromEntries(opciones.body), {
    grant_type: "refresh_token", client_id: process.env.GMAIL_CLIENT_ID,
    client_secret: process.env.GMAIL_CLIENT_SECRET, refresh_token: process.env.GMAIL_REFRESH_TOKEN,
  });
  for (const tipo of ["registro", "recuperacion", "contacto"]) await enviarCodigo({ ...codigo, tipo });
  assert.equal(envio.mock.callCount(), 4);
  for (const llamada of envio.mock.calls.slice(1)) {
    const [destino, solicitud] = llamada.arguments;
    assert.equal(destino, "https://gmail.googleapis.com/gmail/v1/users/tienda%40example.test/messages/send");
    assert.equal(solicitud.method, "POST");
    assert.equal(solicitud.redirect, "error");
    assert.equal(solicitud.headers.Authorization, "Bearer " + acceso.access_token);
    const { raw } = JSON.parse(solicitud.body);
    assert.match(raw, /^[\w-]+$/);
    const mime = Buffer.from(raw, "base64url").toString();
    assert.match(mime, /From: Electronova <tienda@example\.test>/i);
    assert.match(mime, /To: persona@example\.test/i);
    assert.match(mime, /Content-ID: <logo-electronova@electronova>/i);
    assert.match(mime, /Content-Type: text\/html/i);
    assert.match(mime, /0000123456/);
    assert.doesNotMatch(mime, /ficticio|renovacion-/);
  }
});

test("Una configuración incompleta o desconocida no activa SMTP por accidente", async t => {
  const solicitudes = simular(t, () => assert.fail("No se debe usar la red"));
  process.env.EMAIL_PASS = "abcdefghijklmnop";
  delete process.env.GMAIL_CLIENT_SECRET;
  await assert.rejects(verificarRemitente(), { code: "CONFIG_GMAIL_API" });
  process.env.EMAIL_TRANSPORT = "gmail";
  await assert.rejects(verificarRemitente(), { code: "CONFIG_TRANSPORTE" });
  assert.equal(solicitudes.mock.callCount(), 0);
});

test("Se descartan permisos insuficientes y se renueva el token próximo a vencer", async t => {
  const respuestas = [{ ...acceso, scope: "openid" }, { ...acceso, expires_in: 5 }, acceso];
  const solicitudes = simular(t, async () => Response.json(respuestas.shift()));
  await assert.rejects(verificarRemitente(), { code: "GMAIL_OAUTH" });
  await verificarRemitente();
  await verificarRemitente();
  assert.equal(solicitudes.mock.callCount(), 3);
});

test("Los rechazos no exponen datos ni repiten la entrega y un 401 invalida el token", async t => {
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(args.join(" ")));
  const privado = "secreto-ficticio persona@example.test 0000123456";
  const respuestas = [Response.json(acceso), Response.json({ error: privado }, { status: 401 }),
    Response.json(acceso), Response.json({}), new Error(privado)];
  const solicitudes = simular(t, async () => {
    const respuesta = respuestas.shift();
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  for (const total of [2, 4, 5]) {
    await assert.rejects(enviarCodigo(codigo), error => {
      assert.equal(error.status, 503);
      assert.doesNotMatch(error.message, /ficticio|example\.test|0000123456/);
      return true;
    });
    assert.equal(solicitudes.mock.callCount(), total);
  }
  assert.equal(solicitudes.mock.calls[2].arguments[0], tokenUrl);
  assert.doesNotMatch(logs.join(" "), /ficticio|example\.test|0000123456/);
});
