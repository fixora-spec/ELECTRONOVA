import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomInt } from "node:crypto";
import mongoose from "mongoose";
import dotenv from "dotenv";
import sharp from "sharp";
import nodemailer from "nodemailer";
import { CodigoContacto } from "../src/models/CodigoContacto.js";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Sesion } from "../src/models/Sesion.js";
import { Categoria } from "../src/models/Categoria.js";
import { Producto } from "../src/models/Producto.js";
import { Pedido } from "../src/models/Pedido.js";
import { CobroYape } from "../src/models/CobroYape.js";

const uri = process.env.TEST_MONGODB_URI;
const clave = () => randomBytes(16).toString("hex");
const omitir = !uri && "Define TEST_MONGODB_URI con una base local electronova_test para ejecutar esta prueba.";

test("Flujo HTTP con MongoDB local: cuentas, pedido, conciliación de Yape y boleta", {
  skip: omitir, timeout: 60000,
}, async (t) => {
  if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/electronova_test$/.test(uri)) {
    throw new Error("Solo se admite MongoDB de loopback con la base electronova_test, sin opciones, credenciales ni otros servidores.");
  }
  assert.equal(mongoose.connection.readyState, 0, "Se requiere un proceso de prueba sin conexiones previas.");
  // La aplicación usa credenciales sintéticas y nunca carga .env ni contacta un proveedor.
  const entorno = process.env;
  process.env = { NODE_ENV: "test", JWT_SECRET: clave() + clave() };
  t.mock.method(dotenv, "config", () => ({ parsed: {} }));
  process.env.EMAIL_USER = "tienda@example.test";
  process.env.EMAIL_PASS = clave().slice(0, 16);
  let pinRegistro, solicitudRegistro;
  t.mock.method(nodemailer, "createTransport", () => ({
    async verify() { return true; },
    async sendMail(mensaje) {
      pinRegistro = mensaje.text.match(/\b\d{10}\b/)[0];
      return { accepted: [mensaje.to.address] };
    },
  }));
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async () => assert.fail("No se admiten llamadas externas en esta prueba."));

  const sufijo = clave().slice(0, 14);
  const correo = `cliente${sufijo}@example.com`;
  const contraseña = "Ab1" + clave().slice(0, 12);
  const password = "Ad2" + clave().slice(0, 12);
  let servidor, yape, admin, segundoAdmin, otro, categoria, producto;
  const registrosMinimos = new Set();
  let registrar = false;
  t.after(async () => {
    try {
      if (servidor?.listening) await new Promise((resolve) => servidor.close(resolve));
      if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== "electronova_test") return;
      // Borrar solo documentos de esta ejecución, también si falla una comprobación.
      if (solicitudRegistro) await CodigoContacto.deleteOne({ solicitud: solicitudRegistro });
      const cliente = registrar ? await Usuario.findOne({ correo }).select("_id") : null;
      const ids = [cliente?._id, otro?._id, admin?._id, segundoAdmin?._id].filter(Boolean);
      const compradores = [cliente?._id, otro?._id].filter(Boolean).map(String);
      if (producto && compradores.length) {
        await Pedido.deleteMany({ "cliente.id": { $in: compradores }, "items.idProducto": String(producto._id) });
      }
      if (registrosMinimos.size) await Pedido.deleteMany({ _id: { $in: [...registrosMinimos] }, eliminado: true });
      if (ids.length) await Sesion.deleteMany({ userId: { $in: ids } });
      if (producto) await Producto.deleteOne({ _id: producto._id });
      if (categoria) await Categoria.deleteOne({ _id: categoria._id });
      if (admin) await Administrador.deleteOne({ _id: admin._id });
      if (segundoAdmin) await Administrador.deleteOne({ _id: segundoAdmin._id });
      if (otro) await Usuario.deleteOne({ _id: otro._id });
      if (cliente) await Usuario.deleteOne({ _id: cliente._id, correo });
      if (yape) await CobroYape.deleteOne({ _id: yape._id, fecha: yape.fecha, titular: yape.titular, qr: yape.qr });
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
  await Promise.all([Pedido.init(), Usuario.init(), Administrador.init(), Sesion.init()]);
  assert.ok(!await CobroYape.exists({ _id: "actual" }), "Usa una base de pruebas sin un QR anterior. No se sobrescribirá.");
  yape = await CobroYape.create({ _id: "actual", titular: "Ejemplo", qr: "data:image/png;base64,abcd" });
  admin = await Administrador.create({ nombre: "Admin Prueba", correo: `admin${sufijo}@example.com`, contraseña: password });
  segundoAdmin = await Administrador.create({ nombre: "Otro Admin", correo: `tienda${sufijo}@example.com`, contraseña: password });
  otro = await Usuario.create({ nombre: "Otro Cliente", correo: `otro${sufijo}@example.com`, contraseña });
  categoria = await Categoria.create({ nombre: "Prueba " + sufijo, idAdministrador: admin._id });
  producto = await Producto.create({
    nombre: "Lámpara " + sufijo, estado: true, precio: 12.35, idCategoria: categoria._id, idAdministrador: admin._id,
  });

  servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const base = "http://127.0.0.1:" + servidor.address().port;
  async function solicitar(ruta, token, datos, esperado = 200) {
    const method = datos === undefined ? "GET" : "POST";
    const headers = { "X-Electronova": "pedido" };
    if (token) headers.Authorization = "Bearer " + token;
    if (datos !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetchLocal(base + ruta, {
      method, headers, body: JSON.stringify(datos), redirect: "error", signal: AbortSignal.timeout(15000),
    });
    const permitidos = [esperado].flat();
    assert.ok(permitidos.includes(res.status), `${method} ${ruta} devolvió ${res.status}, se esperaba ${permitidos.join(" o ")}.`);
    if (res.status === 200 && ruta.endsWith("/pdf")) {
      assert.match(res.headers.get("content-type"), /^application\/pdf/);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
      return bytes;
    }
    return res.json();
  }

  assert.ok(!await Usuario.exists({ correo }));
  registrar = true;
  const registro = { nombres: "Primer", apellidos: "Cliente", correo, contraseña, confirmarContraseña: contraseña };
  await solicitar("/auth/register", null, { ...registro, rol: "ADMINISTRATOR" }, 400);
  await solicitar("/auth/register", null, registro, 400);
  const reto = await solicitar("/auth/register/codigo", null, registro, 202);
  solicitudRegistro = reto.solicitud;
  assert.ok(!await Usuario.exists({ correo }));
  const cliente = await solicitar("/auth/register", null, { ...registro, solicitud: solicitudRegistro, pin: pinRegistro }, 201);
  assert.equal(cliente.user.rol, "CLIENTE");
  const token = cliente.accessToken;
  const operador = (await solicitar("/auth/login", null, { correo: admin.correo, contraseña: password })).accessToken;
  const colega = (await solicitar("/auth/login", null, { correo: segundoAdmin.correo, contraseña: password })).accessToken;
  const ajeno = (await solicitar("/auth/login", null, { correo: otro.correo, contraseña })).accessToken;
  assert.equal((await solicitar("/auth/me", operador)).user.rol, "ADMINISTRATOR");
  assert.equal((await solicitar("/auth/me", ajeno)).user.rol, "CLIENTE");
  const avisos = async sesion => (await solicitar("/api/pedidos/avisos", sesion)).total;
  await solicitar("/pedidos/avisos", null, undefined, 401);
  const inicial = await avisos(operador);
  const inicialColega = await avisos(colega);

  const articulo = { idProducto: String(producto._id), cantidad: 2, precioVisto: 12.35 };
  const carrito = {
    claveSolicitud: clave(), items: [articulo], metodo: "yape",
    entrega: { tipo: "recojo", telefono: "900000000", direccion: "", referencia: "" },
  };
  await solicitar("/pedidos", null, carrito, 401);
  await solicitar("/pedidos", token, { ...carrito, claveSolicitud: clave(), items: [{ ...articulo, precioVisto: 12 }] }, 409);
  await solicitar("/pedidos", token, { ...carrito, claveSolicitud: clave(), items: [{ ...articulo, cantidad: 41 }] }, 400);
  const pedido = await solicitar("/pedidos", token, carrito, 201);
  await solicitar("/pedidos/" + pedido.codigo + "/eliminar", operador, {
    password, estado: "anulado", soloImagenes: false,
  }, 409);
  assert.equal(pedido.estado, "pendiente");
  assert.equal(pedido.total, 24.7);
  assert.match(pedido.codigo, /^[a-f\d]{32}$/i);
  const ruta = "/pedidos/" + pedido.codigo;
  const repetido = await solicitar("/pedidos", token, carrito, [200, 201]);
  assert.equal(repetido.codigo, pedido.codigo);
  await t.test("Un pedido nuevo avisa una vez a cada administrador y cada lectura es personal", async () => {
    assert.equal(await avisos(operador), inicial + 1);
    assert.equal(await avisos(token), 0);
    assert.equal((await solicitar(ruta, operador)).sinLeer, true);
    assert.equal((await solicitar(ruta, token)).sinLeer, false);
    await solicitar(ruta + "/leer", token, { estado: "pendiente" }, 404);
    await solicitar(ruta + "/leer", operador, { estado: "pendiente", usuario: "otro" }, 400);
    await solicitar(ruta + "/leer", operador, { estado: "pendiente" });
    await solicitar(ruta + "/leer", operador, { estado: "pendiente" });
    assert.equal((await solicitar(ruta, operador)).sinLeer, false);
    assert.equal((await solicitar(ruta, colega)).sinLeer, true);
    assert.equal(await avisos(operador), inicial);
    assert.equal(await avisos(colega), inicialColega + 1);
  });
  assert.equal((await solicitar(ruta, token)).estado, "pendiente");
  await solicitar(ruta, ajeno, undefined, 404);
  await solicitar(ruta + "/pdf", token, undefined, 409);
  await solicitar("/pedidos/recientes", token, undefined, 403);
  await solicitar("/pedidos/mios", operador, undefined, 403);
  const mios = await solicitar("/pedidos/mios", token);
  assert.equal(mios.total, 1);
  assert.equal(mios.pedidos[0].codigo, pedido.codigo);
  assert.equal((await solicitar("/pedidos/mios", ajeno)).total, 0);
  const recientes = async () => {
    const lista = await solicitar("/pedidos/recientes", operador);
    return Array.isArray(lista) ? lista : lista.pedidos;
  };
  assert.ok(!(await recientes()).some((p) => p.codigo === pedido.codigo));

  const operacion = "OP" + randomInt(100000, 1000000);
  const confirmar = { password, importeCentimos: 2470, referencia: operacion };
  assert.equal((await solicitar(ruta + "/reportar", token, { operacion })).estado, "revision");
  const borrar = { password, estado: "pagado", soloImagenes: false };

  await t.test("Una lectura atrasada no oculta el aviso de operación reportada", async () => {
    await solicitar(ruta + "/leer", operador, { estado: "pendiente" }, 404);
    assert.equal(await avisos(operador), inicial + 1);
    assert.equal(await avisos(colega), inicialColega + 1);
    const bandeja = await solicitar("/pedidos/admin?q=" + pedido.codigo, operador);
    assert.equal(bandeja.pedidos[0].sinLeer, true);
    await solicitar(ruta + "/leer", operador, { estado: "revision" });
    assert.equal(await avisos(operador), inicial);
    assert.equal(await avisos(token), 0);
  });
  await solicitar(ruta + "/eliminar", operador, { ...borrar, soloImagenes: true }, 409);
  await solicitar(ruta + "/confirmar", token, confirmar, 403);
  await solicitar(ruta + "/confirmar", operador, { ...confirmar, importeCentimos: 2471 }, [400, 409]);
  assert.equal((await solicitar(ruta, token)).estado, "revision");
  await solicitar(ruta + "/pdf", token, undefined, 409);
  assert.equal(await Pedido.exists({ codigo: pedido.codigo, boletaPdf: { $ne: null } }), null);
  await solicitar(ruta + "/confirmar", operador, { ...confirmar, password: "Incorrecta123" }, 403);
  await solicitar(ruta + "/confirmar", operador, { ...confirmar, referencia: "DISTINTA1" }, 409);
  await solicitar(ruta + "/pdf", token, undefined, 409);
  assert.equal((await solicitar(ruta + "/confirmar", operador, confirmar)).estado, "pagado");
  const boleta = await solicitar(ruta + "/pdf", token);
  assert.equal((await solicitar(ruta + "/confirmar", operador, confirmar)).estado, "pagado");
  assert.ok(boleta.equals(await solicitar(ruta + "/pdf", token)), "Una confirmación repetida debe conservar el mismo PDF.");
  assert.ok(boleta.equals(await solicitar(ruta + "/pdf", operador)), "Cliente y administrador deben ver la misma boleta.");
  await solicitar(ruta + "/pdf", ajeno, undefined, 404);
  assert.equal((await recientes()).filter((p) => p.codigo === pedido.codigo).length, 1);
  assert.equal(await avisos(colega), inicialColega);
  assert.equal(await avisos(token), 1);
  assert.equal(await avisos(ajeno), 0);
  await solicitar(ruta + "/leer", ajeno, { estado: "pagado" }, 404);
  assert.equal((await solicitar("/pedidos/mios", token)).pedidos[0].sinLeer, true);

  // Una misma referencia de Yape no puede conciliar dos pedidos.
  const segundo = await solicitar("/pedidos", token, { ...carrito, claveSolicitud: clave() }, 201);
  assert.notEqual(segundo.codigo, pedido.codigo);
  const otraRuta = "/pedidos/" + segundo.codigo;
  await solicitar(otraRuta + "/reportar", token, { operacion });
  await solicitar(otraRuta + "/confirmar", operador, confirmar, 409);
  await solicitar(otraRuta + "/pdf", token, undefined, 409);
  assert.equal(await Pedido.countDocuments({ "cliente.id": cliente.user._id, estado: "pagado" }), 1);
  await t.test("El cliente ve dos avisos y puede leer la aprobación o la anulación por separado", async () => {
    await solicitar(otraRuta + "/anular", operador, { password, motivo: "Abono no recibido" });
    assert.deepEqual(await solicitar("/pedidos/avisos", token), { total: 2, pagados: 1, anulados: 1, faltas: 0 });
    await solicitar(ruta + "/leer", token, { estado: "pagado" });
    assert.deepEqual(await solicitar("/pedidos/avisos", token), { total: 1, pagados: 0, anulados: 1, faltas: 0 });
    const leido = await solicitar(ruta, token);
    assert.equal(leido.sinLeer, false);
    assert.equal(leido.lectores, undefined);
    assert.equal((await solicitar(otraRuta, token)).sinLeer, true);
    await solicitar(otraRuta + "/leer", token, { estado: "anulado" });
    assert.equal(await avisos(token), 0);
    await solicitar(otraRuta + "/pdf", token, undefined, 409);
  });
  await t.test("Solo se admite Yape y no se generan pedidos con otro medio", async () => {
    const configuracion = await solicitar("/api/pedidos/configuracion", token);
    assert.deepEqual(Object.keys(configuracion), ["yape"]);
    assert.equal(configuracion.yape.qr, yape.qr);
    assert.equal(pedido.metodo, "yape");
    assert.equal(pedido.cobro.qr, yape.qr);
    assert.deepEqual(Pedido.schema.path("metodo").enumValues, ["yape"]);
    for (const metodo of ["otro", "", undefined]) {
      await solicitar("/api/pedidos", token, { ...carrito, claveSolicitud: clave(), metodo }, 400);
    }
    assert.equal((await solicitar("/pedidos/mios", token)).total, 2);
    await solicitar(ruta + "/verificar", token, {}, 404);
  });
  await t.test("Los pedidos anteriores quedan en consulta sin habilitar un nuevo cobro", async () => {
    const anterior = {
      _id: clave(), codigo: clave(), cliente: { id: String(cliente.user._id) }, items: [articulo],
      fecha: new Date(), totalCentimos: 2470, metodo: "retirado", estado: "pendiente",
      cobro: { qr: "anterior", url: "enlace-anterior" },
    };
    await Pedido.collection.insertOne(anterior);
    const rutaAnterior = "/api/pedidos/" + anterior.codigo;
    const ficha = await solicitar(rutaAnterior, token);
    assert.equal(ficha.estado, "anterior");
    assert.equal(ficha.metodo, "anterior");
    assert.equal(ficha.cobro.qr, undefined);
    assert.equal(ficha.cobro.url, undefined);
    assert.equal((await solicitar("/api/pedidos/admin?estado=anterior&q=" + anterior.codigo, operador)).total, 1);
    assert.equal((await solicitar("/api/pedidos/admin?estado=pendiente&q=" + anterior.codigo, operador)).total, 0);
    await solicitar(rutaAnterior + "/reportar", token, { operacion }, 409);
    await solicitar(rutaAnterior + "/confirmar", operador, confirmar, 409);
    await solicitar(rutaAnterior + "/pdf", token, undefined, 409);
    assert.equal((await Pedido.collection.findOne({ _id: anterior._id })).estado, "pendiente");
  });
  await solicitar("/auth/logout", token, {});
  await solicitar("/pedidos/mios", token, undefined, 401);
  await solicitar("/auth/refresh", null, { refreshToken: cliente.refreshToken }, 401);

  const sesion = await solicitar("/auth/login", null, { correo, contraseña });
  const comprador = sesion.accessToken;
  const perfil = "/usuarios/perfil";
  const crearFoto = async (color) => {
    const png = await sharp({ create: { width: 320, height: 240, channels: 3, background: color } })
      .withMetadata().png().toBuffer();
    return "data:image/png;base64," + png.toString("base64");
  };
  const verificarFoto = async valor => {
    assert.match(valor, /^data:image\/jpeg;base64,/);
    const meta = await sharp(Buffer.from(valor.split(",")[1], "base64")).metadata();
    assert.equal(meta.format, "jpeg");
    assert.equal(meta.exif, undefined, "Los datos EXIF de la foto deben eliminarse.");
  };
  const truncada = "data:image/png;base64,YWJjZA==";
  const imagenAlLimite = (foto, mebibytes) => {
    const bytes = Buffer.alloc(mebibytes * 1024 * 1024);
    Buffer.from(foto.split(",")[1], "base64").copy(bytes);
    return "data:image/png;base64," + bytes.toString("base64");
  };
  await t.test("El perfil permite editar nombres y foto, sin cambiar el correo, el rol ni las oportunidades", async () => {
    await solicitar(perfil, null, undefined, 401);
    await solicitar(perfil, operador, undefined, 403);
    const original = await solicitar(perfil, comprador);
    assert.equal(original.correo, correo);
    assert.equal(original.cuenta.faltas, 0, "Una anulación normal no es una falta.");
    assert.equal(original.cuenta.porcentaje, 100);
    assert.equal(original.cuenta.restantes, 3);
    assert.equal(original.cuenta.sinLeer, 0);
    await solicitar(perfil, comprador, { correo: otro.correo, nombres: "Cambio" }, 400);
    await solicitar(perfil, comprador, { rol: "ADMINISTRATOR" }, 400);
    await solicitar(perfil, comprador, { cuenta: { faltas: 0 } }, 400);
    await solicitar(perfil, comprador, { foto: truncada }, 400);
    const foto = await crearFoto("blue");
    await solicitar(perfil, comprador, { foto: imagenAlLimite(foto, 5) }, 400);
    await solicitar(perfil, comprador, { nombres: "Lucía", foto });
    const nuevo = await solicitar(perfil, comprador);
    assert.equal(nuevo.nombres, "Lucía");
    assert.equal(nuevo.apellidos, original.apellidos);
    assert.equal(nuevo.correo, correo);
    assert.equal(nuevo.contraseña, undefined);
    await verificarFoto(nuevo.foto);
    assert.equal((await solicitar("/auth/me", comprador)).user.nombres, "Lucía");
    assert.notEqual((await solicitar(perfil, ajeno)).foto, nuevo.foto);
    assert.equal((await solicitar(ruta, comprador)).cliente.nombre, pedido.cliente.nombre, "El perfil no reescribe el historial.");
    // El administrador ve el perfil vigente incluso en un pedido anterior al cambio.
    const lista = await solicitar("/pedidos/admin?q=" + pedido.codigo, operador);
    assert.equal(lista.pedidos[0].cliente.foto, nuevo.foto);
    assert.equal((await solicitar(ruta, operador)).cliente.foto, nuevo.foto);
    assert.equal((await recientes()).find(r => r.codigo === pedido.codigo).cliente.foto, nuevo.foto);
    assert.equal((await solicitar(ruta, comprador)).cliente.foto, undefined);
    assert.ok(!JSON.stringify(await Pedido.collection.findOne({ codigo: pedido.codigo })).includes(nuevo.foto));
    await solicitar(perfil, comprador, { foto: null });
    assert.equal((await solicitar(ruta, operador)).cliente.foto, undefined);
    assert.ok(!(await solicitar(perfil, comprador)).foto);
  });

  let envio;
  const captura = await crearFoto("purple");
  await t.test("Domicilio con tres contactos, imagen de referencia y reporte de Yape por captura", async () => {
    const contactos = [
      { nombre: "Marta", telefono: "900000002" },
      { nombre: "Diego", telefono: "900000003" },
    ];
    const entrega = {
      tipo: "envio", nombreContacto: "Ana", telefono: "900000001", contactos,
      direccion: "Jirón de Prueba 123", distrito: "Celendín", provincia: "",
      referencia: "Puerta azul", fotoReferencia: await crearFoto("orange"),
    };
    const pedidoEnvio = { ...carrito, claveSolicitud: clave(), entrega };
    for (const adicional of [{ nombre: "Contacto" }, { nombre: "Otro", telefono: entrega.telefono }]) {
      await solicitar("/pedidos", ajeno, { ...pedidoEnvio, entrega: { ...entrega, contactos: [adicional] } }, 400);
    }
    const creado = await solicitar("/pedidos", ajeno, pedidoEnvio, 201);
    envio = "/pedidos/" + creado.codigo;
    assert.equal((await solicitar("/pedidos", ajeno, pedidoEnvio, [200, 201])).codigo, creado.codigo);
    await solicitar(envio + "/reportar", ajeno, {}, 400);
    await solicitar(envio + "/reportar", ajeno, { captura: truncada }, 400);
    await solicitar(envio + "/reportar", ajeno, { captura: imagenAlLimite(captura, 2) }, 400);
    await solicitar(envio + "/reportar", ajeno, { captura: captura.replace("image/png", "image/jpeg") }, 400);
    assert.equal((await solicitar(envio, ajeno)).estado, "pendiente");
    assert.equal((await solicitar(envio + "/reportar", ajeno, { captura })).estado, "revision");
    assert.equal((await solicitar(envio + "/reportar", ajeno, { captura })).estado, "revision");
    await solicitar(envio + "/pdf", ajeno, undefined, 409);
    await solicitar(envio, comprador, undefined, 404);
    for (const quien of [ajeno, operador]) {
      const detalle = await solicitar(envio, quien);
      assert.equal(detalle.entrega.nombreContacto, entrega.nombreContacto);
      assert.deepEqual(detalle.entrega.contactos.map(({ nombre, telefono }) => ({ nombre, telefono })), contactos);
      assert.equal(detalle.entrega.distrito, entrega.distrito);
      await verificarFoto(detalle.entrega.fotoReferencia);
      await verificarFoto(detalle.pago.captura);
      assert.notEqual(detalle.pago.captura, detalle.entrega.fotoReferencia);
    }
    for (const lista of [
      await solicitar("/pedidos/admin?q=" + creado.codigo, operador),
      await solicitar("/pedidos/mios", ajeno),
    ]) {
      assert.equal(lista.pedidos[0].entrega?.fotoReferencia, undefined);
      assert.equal(lista.pedidos[0].pago?.captura, undefined);
    }
    const conciliacion = { ...confirmar, referencia: "TEST" + sufijo.toUpperCase() };
    assert.equal((await solicitar(envio + "/confirmar", operador, conciliacion)).estado, "pagado");
    assert.ok((await solicitar(envio + "/pdf", ajeno)).equals(await solicitar(envio + "/pdf", operador)));
    assert.deepEqual(await solicitar("/pedidos/avisos", ajeno), { total: 1, pagados: 1, anulados: 0, faltas: 0 });
  });

  const comprobarBloqueo = async (ruta, sesion, datos) => {
    const respuesta = await solicitar(ruta, sesion, datos, 403);
    assert.equal(respuesta.code, "CUENTA_BLOQUEADA");
    assert.equal(respuesta.accessToken, undefined);
    assert.equal(respuesta.cuenta.historial, undefined);
    assert.equal(respuesta.clienteBloqueado, undefined);
    assert.equal(respuesta.cicloBloqueado, undefined);
  };
  await t.test("Cada falta confirmada consume una oportunidad y la tercera bloquea incluso las sesiones abiertas", async () => {
    // Los pedidos de prueba parten del mismo detalle válido, sin exceder el límite de creaciones por IP.
    const items = (await Pedido.findOne({ codigo: pedido.codigo }).lean()).items;
    for (let numero = 1; numero <= 3; numero++) {
      const codigo = clave();
      await Pedido.create({
        _id: clave(), codigo, cliente: { id: String(cliente.user._id), correo, nombre: "Lucía Cliente" },
        metodo: "yape", estado: "pendiente", items, totalCentimos: 2470, entrega: carrito.entrega,
        cobro: { qr: yape.qr, titular: yape.titular },
      });
      const detalle = "/pedidos/" + codigo;
      const sancion = { password, motivo: "Reporte falso comprobado " + numero, falta: true };
      if (numero === 1) {
        await solicitar(detalle + "/anular", operador, sancion, [400, 409]);
        assert.equal((await solicitar(detalle, operador)).cuenta.faltas, 0);
      }
      const reporte = { operacion: "PRUEBA" + numero, ...(numero === 1 ? { captura } : {}) };
      await solicitar(detalle + "/reportar", comprador, reporte);
      await solicitar(detalle + "/anular", comprador, sancion, 403);
      await solicitar(detalle + "/anular", operador, sancion);
      const { cuenta } = await solicitar(detalle, operador);
      assert.equal(cuenta.faltas, numero);
      assert.equal(cuenta.restantes, 3 - numero);
      assert.equal(cuenta.porcentaje, [100, 67, 33, 0][numero]);
      assert.equal(cuenta.bloqueada, numero === 3);
      assert.ok(cuenta.historial.some(h => h.codigo === codigo && h.motivo === sancion.motivo));
      await solicitar(detalle + "/pdf", operador, undefined, 409);
      if (numero === 3) break;
      const ficha = await solicitar(detalle, comprador);
      assert.equal(ficha.pago.falta, true);
      assert.equal(ficha.pago.motivo, sancion.motivo);
      await solicitar(detalle + "/leer", comprador, { estado: "anulado" });
      assert.equal((await solicitar("/pedidos/avisos", comprador)).faltas, 1);
      await solicitar(perfil + "/leer", ajeno, { codigos: [codigo] }, 404);
      const personal = (await solicitar(perfil, comprador)).cuenta;
      assert.equal(personal.porcentaje, cuenta.porcentaje);
      assert.equal(personal.sinLeer, 1, "Abrir el pedido no borra el aviso de perfil.");
      await solicitar(perfil + "/leer", comprador, { codigos: [codigo] });
      assert.equal((await solicitar("/pedidos/avisos", comprador)).faltas, 0);
      assert.equal((await solicitar(perfil, comprador)).cuenta.sinLeer, 0);
    }
    await comprobarBloqueo("/auth/me", comprador);
    await comprobarBloqueo("/pedidos/mios", comprador);
    await comprobarBloqueo(perfil, comprador, { nombres: "Nuevo" });
    await comprobarBloqueo("/auth/refresh", null, { refreshToken: sesion.refreshToken });
    await comprobarBloqueo("/auth/login", null, { correo, contraseña });
    const incorrecta = await solicitar("/auth/login", null, { correo, contraseña: "OtraClave123" });
    assert.ok(incorrecta.issues?.length && !incorrecta.cuenta && !incorrecta.accessToken);
    assert.equal((await solicitar(perfil, ajeno)).cuenta.faltas, 0);
  });

  await t.test("Solo un administrador reautenticado puede anticipar el bloqueo y no cambia un pago acreditado", async () => {
    const datos = { password, motivo: "Bloqueo manual de prueba" };
    await solicitar(envio + "/bloquear", ajeno, datos, 403);
    await solicitar(envio + "/bloquear", operador, { ...datos, password: "Incorrecta123" }, 403);
    assert.equal((await solicitar(perfil, ajeno)).cuenta.bloqueada, false);
    await solicitar(envio + "/bloquear", operador, datos);
    const detalle = await solicitar(envio, operador);
    assert.equal(detalle.cuenta.bloqueada, true);
    assert.equal(detalle.cuenta.manual, true);
    assert.equal(detalle.estado, "pagado");
    await comprobarBloqueo("/pedidos/mios", ajeno);
    await comprobarBloqueo("/auth/login", null, { correo: otro.correo, contraseña });
  });

  await t.test("Desbloqueo manual con dos oportunidades reales y un solo registro ante dos solicitudes", async () => {
    const destino = envio + "/desbloquear";
    const datos = { password, oportunidades: 2 };
    await solicitar(destino, null, datos, 401);
    await solicitar(destino, operador, { ...datos, password: "Incorrecta123" }, 403);
    for (const oportunidades of [0, 4, 1.5, "2"]) {
      await solicitar(destino, operador, { password, oportunidades }, 400);
    }
    assert.equal((await solicitar(envio, operador)).cuenta.bloqueada, true);
    const respuestas = await Promise.all([operador, colega].map(tokenAdmin =>
      solicitar(destino, tokenAdmin, datos, [200, 409])));
    assert.equal(respuestas.filter(r => r.cuenta).length, 1);
    const { cuenta, estado } = respuestas.find(r => r.cuenta);
    assert.equal(estado, "pagado");
    assert.equal(cuenta.manual, false);
    assert.equal(cuenta.bloqueada, false);
    assert.equal(cuenta.faltas, 0);
    assert.equal(cuenta.restantes, 2);
    assert.equal(cuenta.porcentaje, 67);
    assert.equal(cuenta.huboDesbloqueo, true);
    assert.equal(cuenta.numeroDesbloqueos, 1);
    const { desbloqueos } = await Usuario.findById(otro._id).select("+desbloqueos");
    assert.equal(desbloqueos.length, 1);
    assert.equal(desbloqueos[0].bloqueoManual.motivo, "Bloqueo manual de prueba");
    assert.ok(desbloqueos[0].bloqueoManual.administrador.equals(admin._id));
    await solicitar("/auth/me", ajeno, undefined, 401);
    const nueva = await solicitar("/auth/login", null, { correo: otro.correo, contraseña });
    await solicitar(ruta + "/desbloquear", nueva.accessToken, datos, 403);
    const renovada = await solicitar("/auth/refresh", null, { refreshToken: nueva.refreshToken });
    assert.equal((await solicitar(perfil, renovada.accessToken)).cuenta.restantes, 2);
    const guardado = await solicitar(perfil, renovada.accessToken, { nombres: "Carlos" });
    assert.equal(guardado.cuenta.restantes, 2);
  });

  await t.test("Un nuevo ciclo consume solo la oportunidad concedida y conserva las cuatro faltas al devolver tres", async () => {
    const destino = ruta + "/desbloquear";
    const primera = await solicitar(destino, operador, { password, oportunidades: 1 });
    assert.equal(primera.cuenta.restantes, 1);
    assert.equal(primera.cuenta.porcentaje, 33);
    assert.equal(primera.cuenta.historial.length, 3);
    assert.equal(primera.cuenta.sinLeer, 0);
    await solicitar(destino, operador, { password, oportunidades: 3 }, 409);
    await solicitar(perfil, comprador, undefined, 401);
    await solicitar("/auth/refresh", null, { refreshToken: sesion.refreshToken }, 401);
    const nueva = await solicitar("/auth/login", null, { correo, contraseña });
    assert.equal((await solicitar(perfil, nueva.accessToken)).cuenta.restantes, 1);
    const codigo = clave();
    const { items } = await Pedido.findOne({ codigo: pedido.codigo }).lean();
    await Pedido.create({
      _id: clave(), codigo, cliente: { id: String(cliente.user._id), correo, nombre: "Lucía Cliente" },
      metodo: "yape", estado: "revision", items, totalCentimos: 2470, entrega: carrito.entrega,
      cobro: { qr: yape.qr, titular: yape.titular }, pago: { operacion: "PRUEBA4" },
    });
    const detalle = await solicitar("/pedidos/" + codigo + "/anular", operador,
      { password, falta: true, motivo: "Nuevo reporte falso comprobado" });
    assert.equal(detalle.cuenta.faltas, 4);
    assert.equal(detalle.cuenta.restantes, 0);
    assert.equal(detalle.cuenta.bloqueada, true);
    assert.equal(detalle.cuenta.sinLeer, 1);
    assert.equal((await Pedido.findOne({ codigo })).pago.numeroFalta, 4);
    await comprobarBloqueo("/auth/me", nueva.accessToken);
    const { desbloquearCuenta } = await import("../src/services/cuenta.service.js");
    await assert.rejects(desbloquearCuenta(cliente.user._id, segundoAdmin._id, 3, 0), { status: 409 });
    const { cuenta } = await solicitar(destino, colega, { password, oportunidades: 3 });
    assert.equal(cuenta.restantes, 3);
    assert.equal(cuenta.porcentaje, 100);
    assert.equal(cuenta.historial.length, 4);
    assert.equal(cuenta.faltas, 4);
    assert.equal(cuenta.numeroDesbloqueos, 2);
    await solicitar("/auth/me", nueva.accessToken, undefined, 401);
    const final = await solicitar("/auth/login", null, { correo, contraseña });
    assert.equal((await solicitar(perfil, final.accessToken)).cuenta.restantes, 3);
    const { desbloqueos } = await Usuario.findById(cliente.user._id).select("+desbloqueos");
    assert.deepEqual(desbloqueos.map(d => d.faltasAcumuladas), [3, 4]);
    assert.deepEqual(desbloqueos.map(d => d.oportunidades), [1, 3]);
    assert.ok(desbloqueos[1].administrador.equals(segundoAdmin._id));
  });

  await t.test("Solo un administrador reautenticado limpia los adjuntos de un pedido cerrado y mantiene la boleta", async () => {
    const titular = (await solicitar("/auth/login", null, { correo: otro.correo, contraseña })).accessToken;
    const tercero = (await solicitar("/auth/login", null, { correo, contraseña })).accessToken;
    const codigo = envio.split("/").pop();
    const objetivo = envio + "/eliminar";
    const antes = await solicitar(envio + "/pdf", titular);
    const foto = (await solicitar(perfil, titular, { foto: await crearFoto("purple") })).foto;
    const adjuntos = { ...borrar, soloImagenes: true };
    await solicitar(objetivo, null, adjuntos, 401);
    await solicitar(objetivo, titular, adjuntos, 403);
    await solicitar(objetivo, operador, { ...adjuntos, password: "Incorrecta9" }, 403);
    await solicitar(objetivo, operador, { ...adjuntos, estado: "anulado" }, 409);
    await solicitar(objetivo, operador, { ...adjuntos, soloImagenes: "false" }, 400);
    await solicitar(envio + "/disponible", tercero, undefined, 404);
    await Pedido.collection.updateOne({ codigo }, { $set: { "items.0.imagenPrincipal": captura } });
    assert.deepEqual(await solicitar(envio + "/disponible", titular), { tieneImagenes: true });
    const respuesta = await solicitar(objetivo, operador, adjuntos);
    assert.equal(respuesta.tieneImagenes, false);
    assert.equal(respuesta.cliente.foto, foto);
    assert.deepEqual(await solicitar(envio + "/disponible", operador), { tieneImagenes: false });
    assert.equal((await solicitar(envio, titular)).tieneImagenes, false);
    assert.ok(antes.equals(await solicitar(envio + "/pdf", titular)));
    const registro = await Pedido.collection.findOne({ codigo });
    assert.equal(registro.cobro.qr, undefined);
    assert.equal(registro.entrega.fotoReferencia, undefined);
    assert.equal(registro.items[0].imagenPrincipal, undefined);
    assert.equal(registro.pago.captura, undefined);
    assert.ok(registro.entrega.direccion);
    assert.equal((await solicitar("/pedidos/configuracion", operador)).yape.qr, yape.qr);
    assert.equal((await solicitar(perfil, titular)).foto, foto);

    registrosMinimos.add(registro._id);
    assert.equal((await avisos(titular)), 1);
    const resultados = await Promise.all([operador, colega].map(sesionAdmin =>
      solicitar(objetivo, sesionAdmin, borrar, [200, 409, 404])));
    assert.equal(resultados.filter(r => r.eliminado).length, 1);
    assert.equal(await avisos(titular), 0);
    assert.equal((await solicitar(perfil, titular)).foto, foto);
    for (const quien of [titular, operador]) {
      for (const subruta of ["", "/pdf", "/disponible"]) await solicitar(envio + subruta, quien, undefined, 404);
    }
    assert.equal((await solicitar("/pedidos/mios", titular)).total, 0);
    assert.equal((await solicitar("/pedidos/admin?q=" + codigo, operador)).total, 0);
    assert.equal((await solicitar("/pedidos/admin?estado=anterior&q=" + codigo, operador)).total, 0);
    assert.ok(!(await recientes()).some(p => p.codigo === codigo));
    const minimo = await Pedido.collection.findOne({ _id: registro._id });
    assert.deepEqual(Object.keys(minimo).sort(), ["_id", "codigo", "eliminado", "pago"]);
    assert.deepEqual(Object.keys(minimo.pago), ["huellaReferencia"]);
    assert.match(minimo.pago.huellaReferencia, /^[a-f0-9]{64}$/);
    assert.equal(minimo.pago.huellaReferencia, registro.pago.huellaReferencia);
    assert.notEqual(minimo.codigo, codigo);
  });

  await t.test("Eliminar el detalle de una falta mantiene el saldo, el bloqueo y el correlativo sin conservar el texto", async () => {
    const { items } = await Pedido.findOne({ codigo: pedido.codigo }).lean();
    const id = String(cliente.user._id);
    const crearRevision = async () => Pedido.create({
      _id: clave(), codigo: clave(), cliente: { id, nombre: "Nombre privado", correo },
      items, estado: "revision", metodo: "yape", entrega: carrito.entrega, totalCentimos: 2470,
      pago: { captura }, cobro: { titular: yape.titular, qr: yape.qr },
    });
    const sancion = { password, motivo: "Reporte falso comprobado por operador", falta: true };
    const primero = await crearRevision();
    registrosMinimos.add(primero._id);
    const path = "/pedidos/" + primero.codigo;
    const titular = (await solicitar("/auth/login", null, { correo, contraseña })).accessToken;
    const antes = await solicitar("/pedidos/avisos", titular);
    assert.equal((await solicitar(path + "/anular", operador, sancion)).cuenta.restantes, 2);
    assert.equal((await solicitar("/pedidos/avisos", titular)).faltas, 1);
    await solicitar(path + "/eliminar", operador, { ...borrar, estado: "anulado" });
    assert.deepEqual(await solicitar("/pedidos/avisos", titular), antes);
    await solicitar(path, titular, undefined, 404);
    await solicitar(path, operador, undefined, 404);
    assert.equal((await solicitar("/pedidos/mios?estado=anulado&q=" + primero.codigo, titular)).total, 0);
    const saldo = (await solicitar(perfil, titular)).cuenta;
    assert.equal(saldo.restantes, 2);
    assert.equal(saldo.faltas, 5);
    assert.equal(saldo.historial[0].eliminado, true);
    assert.notEqual(saldo.historial[0].motivo, sancion.motivo);
    const minimo = await Pedido.collection.findOne({ _id: primero._id });
    assert.deepEqual(minimo.cliente, { id });
    assert.deepEqual(Object.keys(minimo.pago).sort(), ["falta", "fechaAnulacion", "numeroFalta"]);
    assert.equal(minimo.pago.numeroFalta, 5);
    assert.equal(minimo.items, undefined);
    assert.equal(minimo.entrega, undefined);
    const siguiente = await crearRevision();
    assert.equal((await solicitar("/pedidos/" + siguiente.codigo + "/anular", operador, sancion)).cuenta.restantes, 1);
    assert.equal((await Pedido.findById(siguiente._id)).pago.numeroFalta, 6);
    const ultimo = await crearRevision();
    registrosMinimos.add(ultimo._id);
    await solicitar("/pedidos/" + ultimo.codigo + "/anular", operador, sancion);
    await solicitar("/pedidos/" + ultimo.codigo + "/eliminar", operador, { ...borrar, estado: "anulado" });
    await comprobarBloqueo("/auth/me", titular);
    assert.equal((await solicitar(ruta, operador)).cuenta.bloqueada, true);
    const activada = await solicitar(ruta + "/desbloquear", operador, { password, oportunidades: 2 });
    assert.equal(activada.cuenta.faltas, 7);
    assert.equal(activada.cuenta.restantes, 2);
  });

  await t.test("Eliminar un pago anterior impide reutilizar su referencia o recrearlo con la misma solicitud", async () => {
    const original = await Pedido.findOne({ codigo: pedido.codigo }).lean();
    registrosMinimos.add(original._id);
    // Simula un pedido confirmado antes de añadir la huella al esquema.
    await Pedido.collection.updateOne({ _id: original._id }, { $unset: { "pago.huellaReferencia": 1 } });
    await solicitar(ruta + "/eliminar", operador, borrar);
    await solicitar(ruta, operador, undefined, 404);
    await solicitar(ruta + "/pdf", operador, undefined, 404);
    const { pedidosService } = await import("../src/services/pedidos.service.js");
    await assert.rejects(pedidosService.crear(carrito, { id: cliente.user._id }), { status: 409 });
    const reintento = await Pedido.create({
      _id: clave(), codigo: clave(), cliente: original.cliente, items: original.items, totalCentimos: 2470,
      metodo: "yape", estado: "revision", pago: { operacion }, entrega: carrito.entrega,
    });
    await solicitar("/pedidos/" + reintento.codigo + "/confirmar", operador, confirmar, 409);
    assert.equal((await Pedido.findById(reintento._id)).estado, "revision");
  });
});
