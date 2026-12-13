// Pruebas de presentación, diagnóstico y transporte. Todo el correo queda en memoria.
import test from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { plantillaCodigo } from "../src/utils/plantillasCorreo.js";
import { verificarRemitente, enviarCodigo, comprobarServicioCorreo } from "../src/utils/email.util.js";

test("Los tres mensajes llevan el logo y un código de diez dígitos listo para copiar", async () => {
  const simulador = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const pin = "0000001234";
  const asuntos = new Set();
  for (const tipo of ["registro", "recuperacion", "contacto"]) {
    const mensaje = plantillaCodigo({ tipo, nombre: "José Luis", pin });
    asuntos.add(mensaje.subject);
    assert.ok(mensaje.html.includes("José Luis") && mensaje.text.includes("José Luis"));
    assert.ok(mensaje.html.includes(">" + pin + "<") && mensaje.text.split("\n").includes(pin));
    assert.ok(!mensaje.subject.includes(pin));
    assert.match(mensaje.html, /10 minutos/);
    assert.match(mensaje.html, /5 intentos/);
    assert.doesNotMatch(mensaje.html, /<script|<form|href=|https?:\/\//i);
    const correo = await simulador.sendMail({ from: "prueba@example.test", to: "yo@example.test", ...mensaje });
    assert.match(correo.message.toString(), /Content-ID: <logo-electronova@electronova>/i);
  }
  assert.equal(asuntos.size, 3);
  assert.throws(() => plantillaCodigo({ tipo: "contacto", pin: "123456" }), TypeError);
  assert.ok(!plantillaCodigo({ tipo: "registro", nombre: "<b>falso</b>", pin }).html.includes("falso"));
});

test("La comprobación no envía correos y acepta la clave de aplicación agrupada", async t => {
  const entorno = process.env;
  process.env = { EMAIL_USER: "tienda@example.test", EMAIL_PASS: "" };
  t.after(() => { process.env = entorno; });
  const mock = t.mock.method(nodemailer, "createTransport", options => {
    assert.equal(options.auth.pass, "abcdefghijklmnop");
    assert.equal(options.host, "smtp.gmail.com");
    assert.equal(options.secure, true);
    return { async verify() { return true; } };
  });
  await assert.rejects(verificarRemitente(), { code: "CONFIG_CORREO" });
  assert.equal(mock.mock.callCount(), 0);
  process.env.EMAIL_PASS = "abcd efgh ijkl mnop";
  assert.equal(await verificarRemitente(), process.env.EMAIL_USER);
  assert.equal(mock.mock.callCount(), 1);
});

test("Si Gmail rechaza las credenciales, no se expone información del buzón ni se intenta otra entrega", async t => {
  const entorno = process.env;
  process.env = { EMAIL_USER: "tienda@example.test", EMAIL_PASS: "abcdefghijklmnop" };
  t.after(() => { process.env = entorno; });
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(args.join(" ")));
  const mock = t.mock.method(nodemailer, "createTransport", () => ({
    async verify() {
      throw Object.assign(new Error("Datos privados " + process.env.EMAIL_PASS), { code: "EAUTH" });
    },
    async sendMail() { assert.fail("No debe enviar ningún correo"); },
  }));
  const intentos = await Promise.allSettled([comprobarServicioCorreo(), comprobarServicioCorreo()]);
  assert.equal(mock.mock.callCount(), 1);
  for (const intento of intentos) {
    assert.equal(intento.reason.status, 503);
    assert.doesNotMatch(intento.reason.message, /Datos privados|abcdefghijklmnop|@example/);
  }
  assert.ok(logs[0].includes("Gmail rechazó"));
  assert.doesNotMatch(logs.join(" "), /Datos privados|abcdefghijklmnop|@example/);
});

test("El envío exige que SMTP acepte al destinatario", async t => {
  const entorno = process.env;
  process.env = { EMAIL_USER: "tienda@example.test", EMAIL_PASS: "abcdefghijklmnop" };
  t.after(() => { process.env = entorno; });
  t.mock.method(console, "error", () => {});
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail() { return { accepted: [], rejected: ["persona@example.test"] }; },
  }));
  await assert.rejects(enviarCodigo({
    tipo: "registro", nombre: "Sofía", correo: "persona@example.test", pin: "1234567890",
  }), { status: 503 });
});
