import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const uri = process.env.TEST_MONGODB_URI;
const iniciar = promisify(execFile);

test("El primer inicio solo crea el administrador y los siguientes conservan el inventario", {
  skip: !uri && "Define TEST_MONGODB_URI con una base local electronova_test.",
  timeout: 45000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  const sufijo = randomBytes(12).toString("hex");
  const nombre = "electronova_test_inicio_" + sufijo;
  const local = uri.replace("://localhost", "://127.0.0.1").replace(/electronova_test$/, nombre);
  const conexion = await mongoose.createConnection(local, {
    directConnection: true, serverSelectionTimeoutMS: 5000,
  }).asPromise();
  const db = conexion.db;
  t.after(async () => { await conexion.close(); });
  assert.equal(db.databaseName, nombre);
  assert.equal((await db.listCollections().toArray()).length, 0);
  try {
    const script = fileURLToPath(new URL("../src/scripts/admin-local.js", import.meta.url));
    const preparar = () => iniciar(process.execPath, [script], {
      env: { ...process.env, NODE_ENV: "test", MONGODB_URI: local,
        ADMIN_EMAIL: sufijo + "@example.com", ADMIN_PASS: "E1a" + sufijo },
    });
    await preparar();
    assert.equal(await db.collection("administradors").countDocuments(), 1);
    for (const { name } of await db.listCollections().toArray()) {
      if (name !== "administradors") assert.equal(await db.collection(name).countDocuments(), 0, name);
    }
    const categoria = { nombre: "Categoría " + sufijo };
    const producto = { nombre: "Artículo " + sufijo };
    await db.collection("categorias").insertOne(categoria);
    await db.collection("productos").insertOne(producto);
    await preparar();
    assert.equal(await db.collection("administradors").countDocuments(), 1);
    assert.deepEqual(await db.collection("categorias").find().toArray(), [categoria]);
    assert.deepEqual(await db.collection("productos").find().toArray(), [producto]);
    assert.equal(await db.collection("usuarios").countDocuments(), 0);
  } finally {
    // Únicamente la base aleatoria creada y comprobada vacía por esta prueba.
    if (db.databaseName === nombre) await db.dropDatabase();
  }
});
