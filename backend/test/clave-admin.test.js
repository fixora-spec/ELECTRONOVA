import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import argon2 from "argon2";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Sesion } from "../src/models/Sesion.js";

const uri = process.env.TEST_MONGODB_URI;
const hex = n => randomBytes(n).toString("hex");

test("Cambio privado de contraseña del administrador con MongoDB local", {
  skip: !uri && "Define TEST_MONGODB_URI con una base local electronova_test.",
  timeout: 45000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  assert.equal(mongoose.connection.readyState, 0);
  const dbName = "electronova_test_clave_" + hex(12);
  const entorno = process.env;
  process.env = { NODE_ENV: "test", JWT_SECRET: hex(32) };
  t.mock.method(dotenv, "config", () => ({ parsed: {} }));
  let servidor;
  t.after(async () => {
    try {
      if (servidor?.listening) await new Promise(resolve => servidor.close(resolve));
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      process.env = entorno;
      await mongoose.disconnect();
    }
  });

  const { crearApp } = await import("../src/app.js");
  await mongoose.connect(uri.replace("://localhost", "://127.0.0.1"), {
    dbName, directConnection: true, serverSelectionTimeoutMS: 5000,
  });
  assert.equal(mongoose.connection.name, dbName);
  await Promise.all([Administrador.init(), Usuario.init(), Sesion.init()]);
  const actual = "A1" + hex(8);
  const nueva = "N2!@" + hex(4); // 12 caracteres
  const delCliente = "C3" + hex(8);
  const admin = await Administrador.create({
    nombre: "Administrador ELECTRONOVA", correo: hex(8) + "@example.org", contraseña: actual, rol: "ADMIN",
  });
  const cliente = await Usuario.create({
    nombre: "Cliente", correo: hex(8) + "@example.org", contraseña: delCliente, rol: "CLIENTE",
  });
  servidor = crearApp({ produccion: false }).listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const base = "http://127.0.0.1:" + servidor.address().port + "/auth";

  async function pedir(ruta, datos, esperado, headers = {}) {
    const res = await fetch(base + ruta, {
      method: datos === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(datos), signal: AbortSignal.timeout(10000), redirect: "error",
    });
    assert.equal(res.status, esperado, ruta + " devolvió " + res.status);
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    return res.json();
  }
  const login = (correo, contraseña) => pedir("/login", { correo, contraseña }, 200);
  const acceso = sesion => ({ Authorization: "Bearer " + sesion.accessToken });
  const renovar = (sesion, estado) => pedir("/refresh", { refreshToken: sesion.refreshToken }, estado);
  const perfil = (sesion, estado) => pedir("/me", undefined, estado, acceso(sesion));
  const cambiar = (headers, datos, estado) => pedir("/admin/contrasena", datos, estado, headers);
  const principal = await login(admin.correo, actual);
  const otra = await login(admin.correo, actual);
  const comprador = await login(cliente.correo, delCliente);
  for (const sesion of [principal, otra, comprador]) assert.ok(sesion.accessToken && sesion.refreshToken);
  assert.notEqual(principal.accessToken, otra.accessToken);
  const cabecera = { "X-Electronova": "admin" };
  const cookie = { Cookie: "authToken=" + principal.accessToken + "; refreshToken=" + principal.refreshToken };
  const headers = { ...cookie, ...cabecera };
  const datos = { actual, nueva, confirmar: nueva };

  await t.test("Exige sesión administrativa y la cabecera de la aplicación", async () => {
    await cambiar(cabecera, datos, 401);
    await cambiar({ ...acceso(comprador), ...cabecera }, { ...datos, actual: delCliente }, 403);
    await cambiar(cookie, datos, 403);
  });

  await t.test("Rechaza claves y confirmaciones inválidas sin revocar las sesiones", async () => {
    await cambiar(headers, { ...datos, actual: delCliente }, 400);
    await cambiar(headers, { ...datos, confirmar: nueva + "x" }, 400);
    for (const clave of [
      actual, nueva.slice(0, 11), "X1!" + hex(14), "a".repeat(12), "1".repeat(12),
      " " + nueva, nueva + " ",
    ]) {
      await cambiar(headers, { actual, nueva: clave, confirmar: clave }, 400);
    }
    assert.equal((await Administrador.findById(admin._id)).contraseña, admin.contraseña);
    await perfil(principal, 200);
    await perfil(otra, 200);
  });

  await t.test("Guarda Argon2, invalida ambos accesos y renovaciones y mantiene al cliente", async () => {
    await cambiar(headers, datos, 200);
    const guardado = await Administrador.findById(admin._id);
    assert.match(guardado.contraseña, /^\$argon2/);
    assert.ok(await argon2.verify(guardado.contraseña, nueva));
    assert.ok(!await argon2.verify(guardado.contraseña, actual));
    for (const sesion of [principal, otra]) {
      await perfil(sesion, 401);
      await renovar(sesion, 401);
    }
    assert.equal((await perfil(comprador, 200)).user.rol, "CLIENTE");
    assert.equal((await renovar(comprador, 200)).user._id, String(cliente._id));
    assert.equal((await Usuario.findById(cliente._id)).contraseña, cliente.contraseña);
  });

  await t.test("Solo admite la clave nueva, conserva identidad y rol y acepta hasta 30 caracteres", async () => {
    const anterior = await login(admin.correo, actual);
    assert.ok(anterior.issues?.length && !anterior.accessToken && !anterior.refreshToken);
    const vigente = await login(admin.correo, nueva);
    assert.equal(vigente.user._id, String(admin._id));
    assert.equal(vigente.user.rol, "ADMINISTRATOR");
    assert.equal(vigente.user.nombres, admin.nombre);
    const larga = "Y4!#" + hex(13);
    await cambiar({ ...acceso(vigente), ...cabecera }, { actual: nueva, nueva: larga, confirmar: larga }, 200);
    assert.equal((await login(admin.correo, larga)).user._id, String(admin._id));
  });
});
