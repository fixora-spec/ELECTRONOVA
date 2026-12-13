import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { CodigoContacto } from "../src/models/CodigoContacto.js";
import sharp from "sharp";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Sesion } from "../src/models/Sesion.js";
import { Consulta } from "../src/models/Consulta.js";
import { bloquearCuenta } from "../src/services/cuenta.service.js";

const uri = process.env.TEST_MONGODB_URI;
const hex = n => randomBytes(n).toString("hex");
const sinBase = !uri && "Define TEST_MONGODB_URI con una base local electronova_test para ejecutar esta prueba.";

test("Mensajes privados, respuestas y revisiones de bloqueo con MongoDB local", {
  skip: sinBase, timeout: 60000,
}, async t => {
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/);
  assert.equal(mongoose.connection.readyState, 0);
  const entorno = process.env;
  process.env = { NODE_ENV: "test", JWT_SECRET: hex(32) };
  t.mock.method(dotenv, "config", () => ({ parsed: {} }));
  const correos = [];
  const retos = new Set();
  process.env.EMAIL_USER = "pruebas@example.test";
  process.env.EMAIL_PASS = hex(8);
  t.mock.method(nodemailer, "createTransport", () => ({
    async verify() { return true; },
    async sendMail(mensaje) { correos.push(mensaje); return { accepted: [mensaje.to.address] }; },
  }));
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async () => assert.fail("Esta prueba no utiliza servicios externos."));

  const sufijo = hex(8) + "@example.com";
  const contraseña = "Pe1" + hex(6);
  const password = "Ad2" + hex(6);
  const cliente = new Usuario({ nombre: "Ana Torres", correo: "ana" + sufijo, contraseña });
  const otra = new Usuario({ nombre: "Inés León", correo: "ines" + sufijo, contraseña });
  const admin = new Administrador({ nombre: "Admin Prueba", correo: "tienda" + sufijo, contraseña: password });
  const codigos = new Set();
  let servidor;
  t.after(async () => {
    try {
      if (servidor?.listening) await new Promise(resolve => servidor.close(resolve));
      if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== "electronova_test") return;
      // Se eliminan únicamente los registros de esta ejecución.
      await CodigoContacto.deleteMany({ solicitud: { $in: [...retos] } });
      await Consulta.deleteMany({ codigo: { $in: [...codigos] } });
      await Sesion.deleteMany({ userId: { $in: [cliente._id, otra._id, admin._id] } });
      await Usuario.deleteMany({ _id: { $in: [cliente._id, otra._id] } });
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
  assert.equal(mongoose.connection.name, "electronova_test");
  await Promise.all([CodigoContacto.init(), Consulta.init(), Usuario.init(), Administrador.init(), Sesion.init()]);
  await Promise.all([cliente.save(), otra.save(), admin.save()]);
  servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const base = "http://127.0.0.1:" + servidor.address().port;

  async function pedir(ruta, sesion, datos, esperado = 200, cabecera = "mensaje") {
    const method = datos === undefined ? "GET" : "POST";
    const headers = { ...sesion };
    if (datos !== undefined) {
      headers["Content-Type"] = "application/json";
      if (cabecera) headers["X-Electronova"] = cabecera;
    }
    const res = await fetchLocal(base + ruta, {
      method, headers, body: JSON.stringify(datos), redirect: "error", signal: AbortSignal.timeout(12000),
    });
    const valor = await res.json();
    if (res.ok && valor.codigo && ["/mensajes/mios", "/mensajes/invitado", "/mensajes/soporte"].includes(ruta)) {
      codigos.add(valor.codigo);
    }
    assert.ok([esperado].flat().includes(res.status), method + " " + ruta + " devolvió " + res.status +
      ", se esperaba " + esperado + ". " + (valor.message || ""));
    if (ruta.startsWith("/mensajes/") && res.ok) assert.match(res.headers.get("cache-control") || "", /no-store/);
    return { valor, cookies: res.headers.getSetCookie(), status: res.status };
  }
  const api = async (ruta, ...args) => (await pedir("/mensajes" + ruta, ...args)).valor;
  const ingresar = async (usuario, clave = contraseña) => {
    const { valor } = await pedir("/auth/login", null, { correo: usuario.correo, contraseña: clave });
    assert.ok(valor.accessToken);
    return { Authorization: "Bearer " + valor.accessToken };
  };
  const titular = await ingresar(cliente);
  const ajena = await ingresar(otra);
  const operador = await ingresar(admin, password);
  const avisosAdmin = async () => (await api("/admin/avisos", operador)).total;
  const avisos = async sesion => (await api("/avisos", sesion)).total;
  const datos = {
    nombre: cliente.nombre, telefono: "900000001", correo: cliente.correo,
    motivo: "Consulta de productos", mensaje: "¿Tienen diez focos LED disponibles?",
  };
  const bytes = await sharp({ create: { width: 180, height: 120, channels: 3, background: "blue" } })
    .withMetadata().png().toBuffer();
  const imagen = "data:image/png;base64," + bytes.toString("base64");
  async function comprobarImagen(valor) {
    assert.match(valor, /^data:image\/jpeg;base64,/);
    const meta = await sharp(Buffer.from(valor.split(",")[1], "base64")).metadata();
    assert.equal(meta.format, "jpeg");
    assert.equal(meta.exif, undefined);
    assert.equal(meta.width, 180);
  }

  await t.test("El formulario valida campos y permisos antes de crear una consulta", async () => {
    const antes = await avisosAdmin();
    await api("/invitado", null, datos, 403, null);
    await api("/mios", titular, datos, 403, "pedido");
    await api("/mios", null, datos, 401);
    await api("/mios", operador, datos, 403);
    await api("/admin", titular, undefined, 403);
    await api("/admin/avisos", ajena, undefined, 403);
    await api("/avisos", null, undefined, 401);
    for (const cambio of [
      { mensaje: "muy corto" }, { mensaje: "x".repeat(1201) }, { telefono: "123" },
      { correo: "sin-arroba" }, { nombre: " " }, { motivo: "" }, { tipo: "bloqueo" },
    ]) await api("/mios", titular, { ...datos, ...cambio }, 400);
    assert.equal(await avisosAdmin(), antes);
  });

  await t.test("Solo el correo registrado y confirmado puede enviar sin sesión, una sola vez", async () => {
    const antes = await avisosAdmin();
    await api("/invitado", null, datos, 400);
    await api("/invitado/codigo", null, { correo: "invalido" }, 400);
    const solicitar = async correo => {
      const resultado = await api("/invitado/codigo", null, { correo }, 202);
      retos.add(resultado.solicitud);
      assert.deepEqual(Object.keys(resultado).sort(), ["espera", "solicitud", "venceEn"]);
      assert.equal(resultado.venceEn, 600);
      return resultado.solicitud;
    };
    const ajeno = "sin-cuenta" + sufijo;
    const desconocido = await solicitar(ajeno);
    assert.equal(correos.length, 0);
    await api("/invitado", null, { ...datos, correo: ajeno, solicitud: desconocido, pin: "0000000000" }, 400);
    const solicitud = await solicitar(cliente.correo.toUpperCase());
    await api("/invitado/codigo", null, { correo: cliente.correo }, 429);
    assert.equal(correos.length, 1);
    assert.equal(correos[0].to.address, cliente.correo);
    const pin = /\b\d{10}\b/.exec(correos[0].text)[0];
    const registro = await CodigoContacto.collection.findOne({ solicitud });
    assert.notEqual(registro.firma, pin);
    assert.equal(registro.pin, undefined);
    assert.equal(registro.correo, undefined);
    const peticion = { ...datos, imagen, solicitud, pin };
    await api("/invitado", null, { ...peticion, pin: pin === "0000000000" ? "0000000001" : "0000000000" }, 400);
    await api("/invitado", null, { ...peticion, correo: otra.correo }, 400);
    const intento = () => pedir("/mensajes/invitado", null, peticion, [201, 400]);
    const resultados = await Promise.all([intento(), intento()]);
    assert.deepEqual(resultados.map(r => r.status).sort(), [201, 400]);
    const aceptada = resultados.find(r => r.status === 201);
    assert.deepEqual(Object.keys(aceptada.valor).sort(), ["codigo", "estado"]);
    assert.equal(aceptada.cookies.length, 0);
    await api("/invitado", null, peticion, 400);
    const { codigo } = aceptada.valor;
    assert.equal((await api("/mios", await ingresar(cliente))).mensajes[0].codigo, codigo);
    const hilo = await api("/mios/" + codigo, titular);
    assert.equal(hilo.verificado, true);
    assert.equal(hilo.correo, cliente.correo);
    assert.equal(hilo.invitado, false);
    assert.equal(hilo.foto, undefined);
    await comprobarImagen(hilo.conversacion[0].imagen);
    await api("/mios/" + codigo, ajena, undefined, 404);
    assert.equal(await avisosAdmin(), antes + 1);
    const lista = await api("/admin?estado=pendiente&tipo=contacto&q=" + codigo, operador);
    assert.equal(lista.total, 1);
    assert.equal(lista.mensajes[0].conversacion, undefined);
    assert.equal(lista.mensajes[0].verificado, true);
    await Usuario.updateOne({ _id: cliente._id }, { $set: { fotoPerfil: imagen } });
    assert.equal((await api("/admin?q=" + codigo, operador)).mensajes[0].foto, imagen);
    assert.equal((await api("/admin/" + codigo, operador)).foto, imagen);
    await Usuario.updateOne({ _id: cliente._id }, { $unset: { fotoPerfil: 1 } });
    assert.equal((await api("/admin/" + codigo, operador)).foto, null);
    await Consulta.deleteOne({ codigo });
  });

  await t.test("Los códigos caducan y agotan sus intentos, sin dar acceso a la bandeja", async () => {
    const solicitud = (await api("/invitado/codigo", null, { correo: otra.correo }, 202)).solicitud;
    retos.add(solicitud);
    const pin = /\b\d{10}\b/.exec(correos.at(-1).text)[0];
    const cuerpo = { ...datos, correo: otra.correo, solicitud, pin };
    const diferente = pin === "9999999999" ? "0000000000" : "9999999999";
    for (let n = 0; n < 5; n++) await api("/invitado", null, { ...cuerpo, pin: diferente }, 400);
    await api("/invitado", null, cuerpo, 400);
    assert.equal((await CodigoContacto.findOne({ solicitud })).intentos, 0);
    await CodigoContacto.updateOne({ solicitud }, { $set: { intentos: 5, vence: new Date(0) } });
    await api("/invitado", null, cuerpo, 400);
    assert.equal((await api("/mios", ajena)).total, 0);
  });

  await t.test("Una consulta anterior requiere la cuenta y su clave privada para vincularse", async () => {
    const codigo = hex(16);
    const clave = hex(24);
    codigos.add(codigo);
    const fecha = new Date();
    const { nombre, telefono, correo, motivo, mensaje } = datos;
    await Consulta.create({ codigo, tipo: "contacto", nombre, telefono, correo, motivo, fecha, actualizado: fecha,
      huella: createHash("sha256").update(clave).digest("hex"), conversacion: [{ autor: "cliente", mensaje, fecha }] });
    await api("/invitado/consultar", null, { clave: codigo }, 400);
    await api("/invitado/consultar", null, { clave: hex(24) }, 404);
    await api("/invitado/responder", null, { clave, version: 1, mensaje: "Prueba" }, 410);
    assert.equal((await api("/invitado/consultar", null, { clave })).codigo, codigo);
    await api("/mios/" + codigo, titular, undefined, 404);
    await api("/mios/vincular", ajena, { clave }, 404);
    await api("/mios/vincular", titular, { clave: hex(24) }, 404);
    const vinculado = await api("/mios/vincular", titular, { clave });
    assert.equal(vinculado.codigo, codigo);
    assert.equal(vinculado.invitado, false);
    assert.equal((await api("/mios/" + codigo, titular)).codigo, codigo);
    assert.equal((await Consulta.collection.findOne({ codigo })).huella, undefined);
    await api("/invitado/consultar", null, { clave }, 404);
    await Consulta.deleteOne({ codigo });
  });

  await t.test("Cada cuenta ve solo sus hilos y una lectura atrasada no borra la respuesta más reciente", async () => {
    const antes = await avisosAdmin();
    // El correo enviado por el formulario no puede suplantar al de la sesión.
    const hilo = await api("/mios", titular, { ...datos, correo: otra.correo, telefono: "", imagen: "" }, 201);
    assert.equal(hilo.invitado, false);
    assert.equal(hilo.clave, undefined);
    assert.equal(hilo.correo, cliente.correo);
    assert.equal(hilo.sinLeer, false);
    const propio = "/mios/" + hilo.codigo;
    const alDia = propio + "?desde=" + hilo.codigo + "." + hilo.version;
    assert.deepEqual(await api(alDia, titular), { sinCambios: true });
    await api(alDia, ajena, undefined, 404);
    const interno = "/admin/" + hilo.codigo;
    const lista = await api("/mios?page=1", titular);
    assert.equal(lista.total, 1);
    assert.equal(lista.totalPages, 1);
    assert.equal(lista.page, 1);
    assert.equal(lista.mensajes[0].codigo, hilo.codigo);
    assert.equal(lista.mensajes[0].conversacion, undefined);
    assert.equal((await api("/mios", ajena)).total, 0);
    assert.equal(await avisosAdmin(), antes + 1);
    assert.equal(await avisos(titular), 0);
    const respuesta = { mensaje: "Hay diez unidades en almacén.", version: 1 };
    await api(propio, ajena, undefined, 404);
    await api(propio + "/leer", ajena, { version: 1 }, 404);
    await api(propio + "/responder", ajena, respuesta, 404);
    await api(interno, titular, undefined, 403);
    await api(interno + "/responder", titular, respuesta, 403);
    await api(interno + "/desbloquear", operador, { password, oportunidades: 1 }, 404);
    const enviar = () => pedir("/mensajes" + interno + "/responder", operador, respuesta, [200, 409]);
    const resultados = await Promise.all([enviar(), enviar()]);
    assert.deepEqual(resultados.map(r => r.status).sort(), [200, 409]);
    assert.equal(await avisosAdmin(), antes);
    assert.equal(await avisos(titular), 1);
    assert.equal(await avisos(ajena), 0);
    const primera = await api(propio, titular);
    assert.equal(primera.sinLeer, true);
    assert.equal(primera.estado, "respondido");
    assert.equal(primera.version, 2);
    assert.equal(primera.conversacion.length, 2);
    assert.equal(primera.conversacion[1].mensaje, respuesta.mensaje);
    assert.equal(primera.conversacion[1].administrador, undefined);
    assert.equal(primera.clienteId, undefined);
    assert.equal(primera.huella, undefined);
    await api(propio + "/leer", titular, { version: 1 }, 409);
    assert.equal(await avisos(titular), 1);
    await api(propio + "/leer", titular, { version: 2 });
    assert.equal(await avisos(titular), 0);
    const nuevo = await api(propio + "/responder", titular, { mensaje: "¿Qué precio tienen?", version: 2, imagen });
    assert.equal(nuevo.estado, "pendiente");
    assert.equal(nuevo.version, 3);
    assert.equal(await avisosAdmin(), antes + 1);
    const detalle = await api(interno, operador);
    await comprobarImagen(detalle.conversacion.at(-1).imagen);
    assert.equal(detalle.conversacion.at(-1).autor, "cliente");
  });

  await t.test("El cierre y la eliminación se reflejan en ambas bandejas y liberan los archivos", async () => {
    const hilo = await api("/mios", titular, { ...datos, imagen }, 201);
    const { codigo } = hilo;
    const interno = "/admin/" + codigo;
    const propio = "/mios/" + codigo;
    const borrar = { version: 1, password, soloImagenes: false };
    await api(interno + "/cerrar", operador, { version: 1 }, 409);
    await api(interno + "/eliminar", operador, borrar, 409);
    await api(interno + "/responder", operador, { version: 1, mensaje: "Listo.", imagen });
    await api(interno + "/eliminar", operador, { ...borrar, version: 2 }, 409);
    await api(interno + "/cerrar", titular, { version: 2 }, 403);
    await api(interno + "/cerrar", operador, { version: 1 }, 409);
    const cerrado = await api(interno + "/cerrar", operador, { version: 2 });
    assert.equal(cerrado.estado, "cerrado");
    assert.equal(cerrado.version, 3);
    assert.equal((await api("/admin?estado=cerrado&q=" + codigo, operador)).total, 1);
    assert.equal((await api(propio, titular)).estado, "cerrado");
    for (const [ruta, sesion] of [[interno, operador], [propio, titular]]) {
      await api(ruta + "/responder", sesion, { version: 3, mensaje: "¿Hola?" }, 409);
    }
    await api(interno + "/eliminar", operador, { ...borrar, version: 3, password: "Incorrecta11" }, 403);
    await api(interno + "/eliminar", titular, { ...borrar, version: 3 }, 403);
    const sinFotos = await api(interno + "/eliminar", operador, { ...borrar, version: 3, soloImagenes: true });
    assert.equal(sinFotos.conFoto, false);
    const registro = await Consulta.collection.findOne({ codigo });
    assert.equal(registro.bytesFotos, 0);
    assert.equal(registro.conversacion.length, 2);
    assert.ok(registro.conversacion.every(m => !("imagen" in m)));
    assert.equal((await api(propio + "?desde=" + codigo + ".3", titular)).conFoto, false);
    await api(interno + "/eliminar", operador, { ...borrar, version: 3 }, 409);
    const antes = await avisos(titular);
    assert.deepEqual(await api(interno + "/eliminar", operador, { ...borrar, version: 4 }), { eliminado: true });
    assert.equal(await avisos(titular), antes - 1);
    await api(propio + "?desde=" + codigo + ".4", titular, undefined, 404);
    await api(interno, operador, undefined, 404);
    assert.equal(await Consulta.collection.findOne({ codigo }), null);
  });

  async function permisoSoporte() {
    const { valor, cookies } = await pedir("/auth/login", null, { correo: cliente.correo, contraseña }, 403);
    assert.equal(valor.code, "CUENTA_BLOQUEADA");
    assert.equal(valor.accessToken, undefined);
    assert.equal(valor.clienteBloqueado, undefined);
    const cookie = cookies.find(item => item.startsWith("consultaBloqueo="));
    assert.ok(cookie && /HttpOnly/i.test(cookie));
    assert.ok(!cookies.some(item => /^(authToken|refreshToken)=.+?;/.test(item)));
    return { Cookie: cookie.split(";")[0] };
  }

  await t.test("El permiso de soporte solo abre la revisión vigente y permite enviar una imagen privada", async () => {
    const antes = await avisosAdmin();
    await api("/soporte", null, undefined, 401);
    await api("/soporte", titular, undefined, 401);
    await bloquearCuenta(cliente._id, admin._id, "Se requiere una revisión");
    const erronea = await pedir("/auth/login", null, { correo: cliente.correo, contraseña: "PruebaInvalida1" });
    assert.ok(!erronea.cookies.some(item => item.startsWith("consultaBloqueo=")));
    const permiso = await permisoSoporte();
    await api("/mios", permiso, undefined, 401);
    await api("/admin", permiso, undefined, 401);
    await pedir("/pedidos/mios", permiso, undefined, 401);
    await api("/soporte", { Cookie: permiso.Cookie + "fallo" }, undefined, 401);
    assert.deepEqual(await api("/soporte", permiso), { bloqueada: true, consulta: null });
    const apelar = { mensaje: "Solicito revisar el bloqueo de mi cuenta.", version: 0, imagen };
    await api("/soporte", null, apelar, 401);
    const limite = Buffer.alloc(5 * 1024 * 1024);
    bytes.copy(limite);
    for (const invalida of [
      "data:image/png;base64,AAAA",
      "data:image/png;base64," + limite.toString("base64"),
    ]) await api("/soporte", permiso, { ...apelar, imagen: invalida }, 400);
    assert.equal((await api("/soporte", permiso)).consulta, null);
    const revision = await api("/soporte", permiso, apelar, [200, 201]);
    assert.equal(revision.tipo, "bloqueo");
    assert.equal(revision.version, 1);
    assert.equal(revision.correo, cliente.correo);
    assert.equal(revision.conversacion[0].mensaje, apelar.mensaje);
    assert.equal(await avisosAdmin(), antes + 1);
    const ruta = "/admin/" + revision.codigo;
    const lista = await api("/admin?tipo=bloqueo&estado=pendiente&q=" + revision.codigo, operador);
    assert.equal(lista.total, 1);
    assert.equal(lista.mensajes[0].conFoto, true);
    assert.ok(!JSON.stringify(lista).includes("data:image"));
    const vista = await api(ruta, operador);
    assert.equal(vista.cuenta.bloqueada, true);
    assert.equal(vista.cuenta.manual, true);
    await comprobarImagen(vista.conversacion[0].imagen);
    const respuesta = { mensaje: "Estamos revisando tu solicitud.", version: 1 };
    await api(ruta + "/responder", operador, respuesta);
    assert.equal(await avisosAdmin(), antes);
    const seguimiento = await api("/soporte?desde=" + revision.codigo + ".1", permiso);
    assert.deepEqual(await api("/soporte?desde=" + revision.codigo + ".2", permiso),
      { bloqueada: true, sinCambios: true });
    assert.equal(seguimiento.bloqueada, true);
    assert.equal(seguimiento.consulta.conversacion[1].mensaje, respuesta.mensaje);
    const siguiente = await api("/soporte", permiso, { version: 2, mensaje: "Gracias por su atención." });
    assert.equal(siguiente.codigo, revision.codigo);
    assert.equal(siguiente.version, 3);
    assert.equal(await avisosAdmin(), antes + 1);
    const destino = ruta + "/desbloquear";
    const datosDesbloqueo = { password, oportunidades: 2 };
    await api(destino, ajena, datosDesbloqueo, 403);
    await api(destino, operador, { ...datosDesbloqueo, password: "OtraClave123" }, 403);
    await api(destino, operador, { ...datosDesbloqueo, oportunidades: 4 }, 400);
    assert.equal((await api("/soporte", permiso)).bloqueada, true);
    const activa = await api(destino, operador, datosDesbloqueo);
    assert.equal(activa.cuenta.bloqueada, false);
    assert.equal(activa.cuenta.restantes, 2);
    assert.equal(activa.cuenta.faltas, 0);
    assert.equal((await api("/soporte", permiso)).bloqueada, false);
    await api("/mios", titular, undefined, 401);
    const nuevaSesion = await ingresar(cliente);
    assert.equal((await pedir("/usuarios/perfil", nuevaSesion)).valor.cuenta.restantes, 2);
    await bloquearCuenta(cliente._id, admin._id, "Segunda revisión de la cuenta");
    const nuevoPermiso = await permisoSoporte();
    assert.deepEqual(await api("/soporte", nuevoPermiso), { bloqueada: true, consulta: null });
    const nueva = await api("/soporte", nuevoPermiso, { ...apelar, imagen: "" }, [200, 201]);
    assert.notEqual(nueva.codigo, revision.codigo);
    await api("/soporte", permiso, undefined, 401);
    await api("/soporte", permiso, { version: 1, mensaje: "Intento desde la revisión anterior." }, 401);
    assert.equal((await api(ruta, operador)).cuenta, null);
    await api(destino, operador, datosDesbloqueo, 409);
    const ultima = await api("/soporte", nuevoPermiso);
    assert.equal(ultima.bloqueada, true);
    assert.equal(ultima.consulta.version, 1);
  });
});
