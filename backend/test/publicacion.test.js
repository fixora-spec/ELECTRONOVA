import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.RAILWAY_PUBLIC_DOMAIN = "tienda.example.org";
process.env.FRONTEND_URL = "";
process.env.ALLOWED_ORIGIN = "";
const { crearApp } = await import("../src/app.js");
const { urlReciboPedido } = await import("../src/services/whatsapp.service.js");

async function iniciar(t, produccion) {
  const dist = await mkdtemp(join(tmpdir(), "electronova-web-"));
  t.after(() => rm(dist, { recursive: true, force: true }));
  await mkdir(join(dist, "assets"));
  await writeFile(join(dist, "index.html"), "<title>Tienda</title>");
  await writeFile(join(dist, "assets", "web.js"), "void 0");
  const app = crearApp({ produccion, dist });
  assert.equal(app.get("trust proxy"), produccion ? 1 : false);
  const servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  t.after(() => new Promise(resolve => servidor.close(resolve)));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return (ruta, opciones) => fetch(base + ruta, opciones);
}

test("Producción separa la tienda, los recursos y la API, incluso al recargar un pedido", async t => {
  const pedir = await iniciar(t, true);
  const codigo = "a".repeat(32);
  assert.equal(urlReciboPedido(codigo), "https://tienda.example.org/pedido/" + codigo);
  for (const ruta of ["/", "/productos?q=foco", "/pedido/" + codigo, "/admin/pedidos", "/registro"]) {
    const respuesta = await pedir(ruta, { headers: { Accept: "text/html" } });
    assert.equal(respuesta.status, 200, ruta);
    assert.equal(await respuesta.text(), "<title>Tienda</title>");
    assert.match(respuesta.headers.get("content-security-policy"), /https:\/\/maps.google.com/);
    assert.equal(respuesta.headers.get("ratelimit-limit"), null);
  }
  assert.equal(await (await pedir("/assets/web.js")).text(), "void 0");
  for (const ruta of ["/assets/falta.js", "/.env", "/api/desconocida"]) {
    const respuesta = await pedir(ruta, { headers: { Accept: "text/html" } });
    assert.equal(respuesta.status, 404, ruta);
    assert.match(respuesta.headers.get("content-type"), /application\/json/);
  }
  assert.equal((await pedir("/productos", { method: "POST" })).status, 404);
  assert.equal((await pedir("/api/productos", { method: "POST" })).status, 401);
  assert.equal((await pedir("/api/pedidos/" + codigo + "/pdf?descargar=1")).status, 401);
  assert.equal((await pedir("/api/auth/refresh", { method: "POST" })).status, 401);
  assert.equal((await pedir("/api/refresh", { method: "POST" })).status, 401);
  const estado = await pedir("/healthz");
  assert.deepEqual(await estado.json(), { ok: true });
  assert.equal(estado.headers.get("ratelimit-limit"), null);
});

test("La API acepta credenciales desde el dominio publicado y conserva el límite de solicitudes", async t => {
  const pedir = await iniciar(t, true);
  const origen = "https://tienda.example.org";
  const respuesta = await pedir("/api/empresa/whatsapp", { headers: { Origin: origen } });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get("access-control-allow-origin"), origen);
  assert.equal(respuesta.headers.get("access-control-allow-credentials"), "true");
  assert.ok(Number(respuesta.headers.get("ratelimit-limit")) > 0);
  const externo = await pedir("/api", { headers: { Origin: "https://otro.example.org" } });
  assert.equal(externo.status, 403);
});

test("En desarrollo ambos prefijos siguen disponibles aunque exista una compilación", async t => {
  const pedir = await iniciar(t, false);
  for (const prefijo of ["", "/api"]) {
    assert.equal((await (await pedir(prefijo + "/")).json()).message, "API ELECTRONOVA operativa");
    assert.equal((await pedir(prefijo + "/pedidos/mios")).status, 401);
    assert.equal((await pedir(prefijo + "/refresh", { method: "POST" })).status, 401);
    assert.equal((await pedir(prefijo + "/auth/refresh", { method: "POST" })).status, 401);
  }
});
