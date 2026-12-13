import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Sesion } from "../src/models/Sesion.js";
import { Pedido } from "../src/models/Pedido.js";
import { Consulta } from "../src/models/Consulta.js";

const uri = process.env.TEST_MONGODB_URI;
const codigo = () => randomBytes(16).toString("hex");

test("Retiro individual de faltas desde pedidos y revisiones de bloqueo", {
  skip: !uri && "Define TEST_MONGODB_URI con una base local electronova_test para ejecutar esta prueba.",
  timeout: 60000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  assert.equal(mongoose.connection.readyState, 0);
  const entorno = process.env;
  process.env = { NODE_ENV: "test", JWT_SECRET: codigo() + codigo() };
  t.mock.method(dotenv, "config", () => ({ parsed: {} }));
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async () => assert.fail("No se admiten llamadas externas."));
  const password = "Ad2" + codigo().slice(0, 12);
  const contraseña = "Pe1" + codigo().slice(0, 12);
  const correo = () => codigo() + "@example.com";
  const admin = new Administrador({ nombre: "Administrador", correo: correo(), contraseña: password });
  const clientes = ["Laura", "Diego", "Rosa", "Luis"].map(nombre => new Usuario({ nombre, correo: correo(), contraseña }));
  const [laura, diego, rosa, luis] = clientes;
  const pedidos = [];
  let servidor;
  t.after(async () => {
    try {
      if (servidor?.listening) await new Promise(resolve => servidor.close(resolve));
      if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== "electronova_test") return;
      const ids = clientes.map(c => c._id);
      await Consulta.deleteMany({ clienteId: { $in: ids } });
      await Pedido.deleteMany({ _id: { $in: pedidos } });
      await Sesion.deleteMany({ userId: { $in: [...ids, admin._id] } });
      await Usuario.deleteMany({ _id: { $in: ids } });
      await Administrador.deleteOne({ _id: admin._id });
    } finally {
      await mongoose.disconnect();
      process.env = entorno;
    }
  });
  const { app } = await import("../src/app.js");
  await mongoose.connect(uri.replace("://localhost", "://127.0.0.1"), {
    directConnection: true, serverSelectionTimeoutMS: 5000,
  });
  await Promise.all([Usuario.init(), Administrador.init(), Pedido.init(), Sesion.init(), Consulta.init()]);
  await Promise.all([admin, ...clientes].map(c => c.save()));
  servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const origen = "http://127.0.0.1:" + servidor.address().port;
  async function pedir(ruta, sesion, datos, esperado = 200) {
    const headers = { ...sesion, "X-Electronova": ruta.startsWith("/mensajes/") ? "mensaje" : "pedido" };
    if (datos) headers["Content-Type"] = "application/json";
    const res = await fetchLocal(origen + ruta, {
      method: datos ? "POST" : "GET", headers, body: JSON.stringify(datos),
      redirect: "error", signal: AbortSignal.timeout(12000),
    });
    assert.ok([esperado].flat().includes(res.status), ruta + " devolvió " + res.status + ", se esperaba " + esperado);
    const valor = await res.json();
    if (valor.code === "CUENTA_BLOQUEADA") {
      const permiso = res.headers.getSetCookie().find(c => c.startsWith("consultaBloqueo="));
      assert.ok(permiso);
      return { Cookie: permiso.split(";")[0] };
    }
    return valor;
  }
  const ingresar = async usuario => {
    const datos = await pedir("/auth/login", null, { correo: usuario.correo, contraseña: usuario === admin ? password : contraseña });
    assert.ok(datos.accessToken);
    return { Authorization: "Bearer " + datos.accessToken };
  };
  const operador = await ingresar(admin);
  const ruta = c => "/pedidos/" + c;
  const retiro = c => ruta(c) + "/eliminar-falta";
  const retirar = codigoFalta => ({ password, codigoFalta });
  const motivo = "Reporte no acreditado";
  async function sancionar(usuario) {
    const _id = codigo();
    pedidos.push(_id);
    const pedido = await Pedido.create({
      _id, codigo: codigo(), cliente: { id: String(usuario._id), nombre: usuario.nombre, correo: usuario.correo },
      items: [{ idProducto: codigo().slice(0, 24), nombre: "Foco", precioCentimos: 100, cantidad: 1, subtotalCentimos: 100 }],
      metodo: "yape", totalCentimos: 100, estado: "revision", pago: { operacion: "REPORTE" },
    });
    return pedir(ruta(pedido.codigo) + "/anular", operador, { password, motivo, falta: true });
  }

  await t.test("Un retiro en la revisión recupera el acceso y una nueva falta abre otro ciclo", async () => {
    const anterior = await ingresar(laura);
    const primera = await sancionar(laura);
    const segunda = await sancionar(laura);
    await pedir("/usuarios/perfil/leer", anterior, { codigos: [segunda.codigo] });
    const tercera = await sancionar(laura);
    assert.equal(tercera.cuenta.restantes, 0);
    const soporte = await pedir("/auth/me", anterior, undefined, 403);
    const caso = await pedir("/mensajes/soporte", soporte, { mensaje: "Solicito revisar el pago.", version: 0 }, [200, 201]);
    const destino = "/mensajes/admin/" + caso.codigo + "/eliminar-falta";
    const datos = retirar(segunda.codigo);
    await pedir(destino, operador, { ...datos, password: "Incorrecta123" }, 403);
    const actual = await pedir(destino, operador, datos);
    assert.equal(actual.codigo, caso.codigo);
    assert.equal(actual.cuenta.restantes, 1);
    assert.equal(actual.cuenta.porcentaje, 33);
    assert.equal(actual.cuenta.bloqueada, false);
    assert.equal((await pedir("/mensajes/soporte", soporte)).bloqueada, false);
    await pedir("/auth/me", anterior, undefined, 401);
    const nueva = await ingresar(laura);
    const { cuenta } = await pedir("/usuarios/perfil", nueva);
    assert.equal(cuenta.faltas, 2);
    assert.deepEqual(cuenta.historial.map(f => f.codigo).sort(), [primera.codigo, tercera.codigo].sort());
    const usuario = await Usuario.findById(laura._id).select("+faltasLeidas");
    assert.ok(!usuario.faltasLeidas?.includes(segunda.codigo));
    const detalle = await pedir(ruta(segunda.codigo), nueva);
    assert.equal(detalle.estado, "anulado");
    assert.equal(detalle.pago.motivo, motivo);
    assert.ok(!detalle.pago.falta);
    assert.equal((await pedir(ruta(segunda.codigo) + "/disponible", nueva)).falta, false);
    assert.equal((await sancionar(laura)).cuenta.bloqueada, true, "El hueco del correlativo no debe impedir una nueva falta.");
    await pedir(destino, operador, retirar(primera.codigo), [404, 409]);
    await pedir("/mensajes/soporte", soporte, undefined, 401);
    await pedir("/auth/me", nueva, undefined, 403);
  });

  await t.test("Se exige contraseña, pertenencia y permisos. Dos solicitudes devuelven una sola oportunidad", async () => {
    const sesion = await ingresar(diego);
    const primera = await sancionar(diego);
    const ajena = await sancionar(luis);
    const destino = retiro(primera.codigo);
    const datos = retirar(primera.codigo);
    await pedir(destino, null, datos, 401);
    await pedir(destino, sesion, datos, 403);
    await pedir(destino, operador, { ...datos, password: "Incorrecta123" }, 403);
    await pedir(destino, operador, { ...datos, codigoFalta: "invalido" }, 400);
    await pedir(destino, operador, retirar(ajena.codigo), [404, 409]);
    assert.equal((await pedir(ruta(ajena.codigo), operador)).cuenta.restantes, 2);
    const segunda = await sancionar(diego);
    assert.equal(segunda.cuenta.restantes, 1);
    const resultados = await Promise.all([1, 2].map(() => pedir(destino, operador, datos, [200, 404, 409])));
    assert.equal(resultados.filter(r => r.cuenta).length, 1);
    const vigente = resultados.find(r => r.cuenta);
    assert.equal(vigente.estado, "anulado");
    assert.ok(!vigente.pago.falta);
    assert.equal(vigente.cuenta.restantes, 2);
    assert.equal((await pedir("/pedidos/avisos", sesion)).faltas, 1);
    const lista = (await pedir("/pedidos/mios", sesion)).pedidos;
    assert.deepEqual(lista.filter(p => p.pago.falta).map(p => p.codigo), [segunda.codigo]);
    const base = ruta(segunda.codigo);
    await pedir(base + "/bloquear", operador, { password, motivo: "Revisión manual" });
    const manual = await pedir(retiro(segunda.codigo), operador, retirar(segunda.codigo));
    assert.equal(manual.cuenta.faltas, 0);
    assert.equal(manual.cuenta.bloqueada, true);
    assert.equal(manual.cuenta.manual, true);
    await pedir("/auth/me", sesion, undefined, 403);
    const activa = await pedir(base + "/desbloquear", operador, { password, oportunidades: 2 });
    assert.equal(activa.cuenta.restantes, 2);
    assert.equal(activa.cuenta.bloqueada, false);
  });

  await t.test("Retirar una falta de un pedido ya limpiado respeta el máximo, sin crédito para la siguiente", async () => {
    const primera = await sancionar(rosa);
    const segunda = await sancionar(rosa);
    const tercera = await sancionar(rosa);
    assert.equal(tercera.cuenta.restantes, 0);
    const base = ruta(tercera.codigo);
    await pedir(base + "/desbloquear", operador, { password, oportunidades: 2 });
    await pedir(ruta(primera.codigo) + "/eliminar", operador, { password, estado: "anulado", soloImagenes: false });
    const corregida = await pedir(retiro(tercera.codigo), operador, retirar(primera.codigo));
    assert.equal(corregida.cuenta.restantes, 3);
    assert.equal(corregida.cuenta.faltas, 2);
    assert.ok(!corregida.cuenta.historial.some(f => f.codigo === primera.codigo));
    await pedir(ruta(primera.codigo), operador, undefined, 404);
    const alMaximo = await pedir(retiro(tercera.codigo), operador, retirar(segunda.codigo));
    assert.equal(alMaximo.cuenta.restantes, 3);
    assert.equal(alMaximo.cuenta.faltas, 1);
    assert.equal((await sancionar(rosa)).cuenta.restantes, 2);
  });
});
