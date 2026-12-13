import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import mongoose from "mongoose";
import { prepararAdministrador } from "../src/config/admin-inicial.js";
import { direccionMongo } from "../src/config/db.js";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { crearApp } from "../src/app.js";

test("Producción requiere una conexión explícita y codifica la contraseña de Atlas", () => {
  const env = { NODE_ENV: "production" };
  assert.equal(direccionMongo(env), null);
  env.ATLAS_PASSWORD = "a/b?#@c";
  env.ATLAS_HOST = "cluster.test.mongodb.net";
  const uri = new URL(direccionMongo(env));
  assert.equal(decodeURIComponent(uri.password), env.ATLAS_PASSWORD);
  assert.equal(uri.username, "electronova_app");
  assert.equal(uri.pathname, "/electronova");
  assert.equal(uri.searchParams.get("authSource"), "admin");
  env.ATLAS_HOST += "/otro";
  assert.equal(direccionMongo(env), null);
});

test("Durante la instalación se bloquean las operaciones y se distingue la disponibilidad de la tienda", async t => {
  const app = crearApp({ produccion: true });
  app.locals.disponible = () => false;
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(base + "/healthz")).status, 200);
  assert.equal((await fetch(base + "/readyz")).status, 503);
  assert.equal((await fetch(base + "/api/auth/login", { method: "POST" })).status, 503);
  assert.equal((await fetch(base)).status, 503);
  app.locals.disponible = () => true;
  assert.equal((await fetch(base + "/readyz")).status, 200);
});

const uri = process.env.TEST_MONGODB_URI;
test("El arranque privado solo da de alta al primer administrador y no cambia sus credenciales", {
  skip: !uri && "Requiere una base local de pruebas", timeout: 30000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  const id = randomBytes(12).toString("hex");
  const dbName = "electronova_test_admin_" + id;
  await mongoose.connect(uri, { dbName, directConnection: true });
  assert.equal(mongoose.connection.name, dbName);
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  const vars = { ADMIN_EMAIL: id + "@example.org", ADMIN_PASS: "X9" + id };
  await assert.rejects(prepararAdministrador({}));
  assert.equal(await prepararAdministrador(vars), true);
  assert.equal(await prepararAdministrador({}), false);
  assert.equal(await prepararAdministrador({ ...vars, ADMIN_PASS: "V2" + id }), false);
  assert.equal(await Administrador.countDocuments(), 1);
  const admin = await Administrador.findOne({ correo: vars.ADMIN_EMAIL });
  assert.ok(await admin.comparePassword(vars.ADMIN_PASS));
  assert.equal(await Usuario.countDocuments(), 0);
  assert.equal(await mongoose.connection.db.collection("productos").countDocuments(), 0);
  assert.equal(await mongoose.connection.db.collection("categorias").countDocuments(), 0);
});
