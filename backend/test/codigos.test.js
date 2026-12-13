// Integración HTTP local. Los mensajes se interceptan en memoria, antes de SMTP.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Sesion } from "../src/models/Sesion.js";
import { CodigoContacto } from "../src/models/CodigoContacto.js";

const uri = process.env.TEST_MONGODB_URI;
const hex = n => randomBytes(n).toString("hex");
const registro = "/auth/register";
const pedirRegistro = registro + "/codigo";
const recuperar = "/auth/forgot-password";
const verificar = recuperar + "/verificar";
const restablecer = "/auth/reset-password";

test("Registro y recuperación por correo con MongoDB local", {
  skip: !uri && "Define TEST_MONGODB_URI con una base local electronova_test para ejecutar esta prueba.",
  timeout: 60000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  assert.equal(mongoose.connection.readyState, 0);
  const entorno = process.env;
  process.env = {
    NODE_ENV: "test", JWT_SECRET: hex(32),
    EMAIL_USER: "prueba@example.test", EMAIL_PASS: "abcdefghijklmnop",
  };
  t.mock.method(dotenv, "config", () => ({ parsed: {} }));
  const buzon = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    async verify() { return true; },
    async sendMail(mensaje) {
      buzon.push(mensaje);
      return { accepted: [mensaje.to.address] };
    },
  }));
  const local = globalThis.fetch;
  t.mock.method(globalThis, "fetch", () => assert.fail("No se permite tráfico externo."));

  const sufijo = hex(10) + "@example.com";
  const correo = "cliente" + sufijo;
  const contraseña = "Original1" + hex(5);
  const datos = { nombres: "Sofía", apellidos: "León", correo, contraseña, confirmarContraseña: contraseña };
  const admin = new Administrador({ nombre: "Carla Vega", correo: "admin" + sufijo, contraseña: "Admin2" + hex(6) });
  let servidor, nuevaCuenta = false, sesionInicial;
  const solicitudes = new Set();
  t.after(async () => {
    try {
      if (servidor?.listening) await new Promise(resolve => servidor.close(resolve));
      if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== "electronova_test") return;
      const cliente = nuevaCuenta && await Usuario.findOne({ correo }).select("_id");
      await CodigoContacto.deleteMany({ solicitud: { $in: [...solicitudes] } });
      await Sesion.deleteMany({ userId: { $in: [admin._id, cliente?._id].filter(Boolean) } });
      if (cliente) await Usuario.deleteOne({ _id: cliente._id, correo });
      await Administrador.deleteOne({ _id: admin._id, correo: admin.correo });
    } finally {
      await mongoose.disconnect();
      process.env = entorno;
    }
  });

  const { app } = await import("../src/app.js");
  await mongoose.connect(uri.replace("://localhost", "://127.0.0.1"), {
    directConnection: true, serverSelectionTimeoutMS: 5000,
  });
  assert.equal(mongoose.connection.name, "electronova_test");
  await Promise.all([Usuario.init(), Administrador.init(), CodigoContacto.init(), Sesion.init()]);
  assert.equal(await Usuario.exists({ correo }), null);
  nuevaCuenta = true;
  await admin.save();
  servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const base = "http://127.0.0.1:" + servidor.address().port;

  async function api(ruta, datos, esperado = 200, token) {
    const headers = { "Content-Type": "application/json", "X-Electronova": "mensaje" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await local(base + ruta, {
      method: datos === undefined ? "GET" : "POST", headers,
      body: JSON.stringify(datos), signal: AbortSignal.timeout(10000), redirect: "error",
    });
    const valor = await res.json();
    if (valor.solicitud) solicitudes.add(valor.solicitud);
    assert.ok([esperado].flat().includes(res.status), ruta + " devolvió " + res.status + " en vez de " + esperado);
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    if (valor.solicitud || valor.permiso) {
      assert.equal(res.headers.getSetCookie().length, 0);
      assert.equal(valor.accessToken, undefined);
    }
    return { ...valor, http: res.status };
  }

  async function solicitar(ruta, campos, recibe = true) {
    const antes = buzon.length;
    const respuesta = await api(ruta, campos, 202);
    const { solicitud } = respuesta;
    assert.match(solicitud, /^[a-f0-9]{32}$/);
    assert.deepEqual(respuesta, { solicitud, espera: 60, venceEn: 600, http: 202 });
    assert.equal(buzon.length, antes + Number(recibe));
    if (!recibe) return { solicitud };
    const mensaje = buzon.at(-1);
    assert.equal(mensaje.to.address, campos.correo.toLowerCase());
    assert.equal(mensaje.from.address, process.env.EMAIL_USER);
    const pin = mensaje.text.match(/\b[0-9]{10}\b/g);
    assert.equal(pin?.length, 1);
    assert.ok(mensaje.html.includes(pin[0]) && !mensaje.subject.includes(pin[0]));
    const almacenado = await CodigoContacto.collection.findOne({ solicitud });
    assert.equal(almacenado.intentos, 5);
    assert.equal(almacenado.pin, undefined);
    assert.equal(almacenado.correo, undefined);
    assert.ok(!JSON.stringify(almacenado).includes(contraseña));
    return { solicitud, pin: pin[0] };
  }

  // Simular el paso del tiempo únicamente en solicitudes de esta ejecución.
  async function adelantar(reto, cambios = { creado: new Date(Date.now() - 61000) }) {
    assert.ok(solicitudes.has(reto.solicitud));
    const resultado = await CodigoContacto.updateOne({ solicitud: reto.solicitud }, { $set: cambios });
    assert.equal(resultado.matchedCount, 1);
  }

  await t.test("Solo se crea la cuenta al confirmar el formulario exacto con diez dígitos", async () => {
    await api(registro, datos, 400);
    await api(pedirRegistro, { ...datos, confirmarContraseña: "OtraClave1" }, 400);
    assert.equal(buzon.length, 0);
    const primero = await solicitar(pedirRegistro, datos);
    await api(pedirRegistro, datos, 429);
    await adelantar(primero);
    const reto = await solicitar(pedirRegistro, datos);
    assert.notEqual(primero.solicitud, reto.solicitud);
    await api(registro, { ...datos, ...primero }, 400);
    await api(registro, { ...datos, ...reto, pin: reto.pin.slice(0, 6) }, 400);
    await api(registro, { ...datos, ...reto, nombres: "Andrea" }, 400);
    await api(registro, { ...datos, ...reto, contraseña: "Otro123", confirmarContraseña: "Otro123" }, 400);
    assert.equal(await Usuario.exists({ correo }), null);
    sesionInicial = await api(registro, { ...datos, ...reto }, 201);
    assert.equal(sesionInicial.user.rol, "CLIENTE");
    assert.ok(sesionInicial.accessToken && sesionInicial.refreshToken);
    await api(registro, { ...datos, ...reto }, [400, 409]);
    assert.equal(await Usuario.countDocuments({ correo }), 1);
  });

  let contacto;
  await t.test("La recuperación oculta cuentas desconocidas y rechaza códigos de contacto o caducados", async () => {
    const desconocido = "anonimo" + sufijo;
    const ficticio = await solicitar(recuperar, { correo: desconocido }, false);
    await api(verificar, { correo: desconocido, ...ficticio, pin: "0000000000" }, 400);
    contacto = await solicitar("/mensajes/invitado/codigo", { correo });
    const reto = await solicitar(recuperar, { correo });
    await api(verificar, { correo, ...contacto }, 400);
    await api(verificar, { correo: admin.correo, ...reto }, 400);
    await api(verificar, { correo, ...reto, pin: Number(reto.pin) }, 400);
    await api(restablecer, { id: sesionInicial.user._id, token: sesionInicial.accessToken, nuevaContrasena: "Prueba123" }, 400);
    await adelantar(reto, { vence: new Date(Date.now() - 1000), creado: new Date(Date.now() - 601000) });
    await api(verificar, { correo, ...reto }, 400);
    await api("/auth/me", undefined, 200, sesionInicial.accessToken);
  });

  await t.test("El permiso de cinco minutos caduca, está ligado al titular y se consume una sola vez", async () => {
    const anterior = await solicitar(recuperar, { correo });
    const caducado = await api(verificar, { correo, ...anterior });
    const nuevaContrasena = "Nueva2" + hex(5);
    await adelantar(anterior, { vence: new Date(Date.now() - 1000), creado: new Date(Date.now() - 601000) });
    await api(restablecer, { correo, permiso: caducado.permiso, nuevaContrasena }, 410);
    const reto = await solicitar(recuperar, { correo });
    const { permiso, venceEn } = await api(verificar, { correo, ...reto });
    assert.equal(venceEn, 300);
    assert.match(permiso, /^[a-f0-9]{64}$/);
    const doc = await CodigoContacto.collection.findOne({ solicitud: reto.solicitud });
    assert.notEqual(doc.permiso, permiso);
    await api(verificar, { correo, ...reto }, 400);
    await api(restablecer, { correo: admin.correo, permiso, nuevaContrasena }, 410);
    await api(restablecer, { correo, permiso, nuevaContrasena: "abc" }, 400);
    const cambiar = () => api(restablecer, { correo, permiso, nuevaContrasena }, [200, 410]);
    const intentos = await Promise.all([cambiar(), cambiar()]);
    assert.deepEqual(intentos.map(r => r.http).sort(), [200, 410]);
    await api("/auth/me", undefined, 401, sesionInicial.accessToken);
    await api("/auth/refresh", { refreshToken: sesionInicial.refreshToken }, 401);
    const vieja = await api("/auth/login", { correo, contraseña });
    assert.ok(vieja.issues?.length && !vieja.accessToken);
    const nueva = await api("/auth/login", { correo, contraseña: nuevaContrasena });
    assert.equal(nueva.user._id, sesionInicial.user._id);
    // Hasta los códigos de contacto anteriores al cambio dejan de funcionar.
    await api("/mensajes/invitado", {
      ...contacto, nombre: "Sofía León", correo, motivo: "Consulta de productos", mensaje: "Deseo una cotización de focos.",
    }, 400);
  });

  await t.test("El administrador puede recuperar su cuenta y conserva su rol", async () => {
    const correo = admin.correo;
    const reto = await solicitar(recuperar, { correo });
    const { permiso } = await api(verificar, { correo, ...reto });
    const nuevaContrasena = "Admin3" + hex(5);
    await api(restablecer, { correo, permiso, nuevaContrasena });
    const nueva = await api("/auth/login", { correo, contraseña: nuevaContrasena });
    assert.equal(nueva.user.rol, "ADMINISTRATOR");
    assert.equal(nueva.user._id, String(admin._id));
  });
});
