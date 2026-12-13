// Pruebas en memoria. No abren conexiones ni cargan el archivo .env.
import test from "node:test";
import assert from "node:assert/strict";
import argon2 from "argon2";
import { CodigoContacto } from "../src/models/CodigoContacto.js";
import { Administrador } from "../src/models/Administrador.js";
import { Usuario } from "../src/models/Usuario.js";
import { Pedido } from "../src/models/Pedido.js";
import { Sesion } from "../src/models/Sesion.js";
import { registerUserSchema, loginUserSchema, passwordNueva } from "../src/schemas/auth.schema.js";
import { authService } from "../src/services/auth.service.js";
import { adminMiddleware, authMiddleware, sesionVigente } from "../src/middlewares/auth.middleware.js";

const datos = { nombre: "Cuenta de prueba", correo: "prueba@example.com", contraseña: "Ejemplo1" };

test("El registro público admite solo clientes", () => {
  assert.equal(registerUserSchema.parse(datos).rol, "CLIENTE");
  for (const rol of ["ADMIN", "ADMINISTRADOR", "ADMINISTRATOR", "admin", "VENDEDOR"]) {
    assert.equal(registerUserSchema.safeParse({ ...datos, rol }).success, false);
  }
});

test("La recuperación aplica las reglas de registro y el ingreso admite claves antiguas", () => {
  assert.ok(loginUserSchema.safeParse({ ...datos, contraseña: "abcd1" }).success);
  for (const contraseña of ["abcd1", "abcdef", "123456", "abc$123", "a".repeat(30) + "1"]) {
    assert.equal(passwordNueva.safeParse(contraseña).success, false);
    assert.equal(registerUserSchema.safeParse({ ...datos, contraseña }).success, false);
  }
  assert.ok(passwordNueva.safeParse(datos.contraseña).success);
});

function simularCuenta(t, modelo, faltas = []) {
  const cuenta = new modelo({ ...datos, rol: "ADMINISTRATOR" });
  t.mock.method(cuenta, "comparePassword", async () => true);
  t.mock.method(Administrador, "findOne", async () => modelo === Administrador ? cuenta : null);
  t.mock.method(Usuario, "findOne", () => ({ select: async () => modelo === Usuario ? cuenta : null }));
  t.mock.method(Pedido, "find", (filtro) => {
    assert.deepEqual(filtro, {
      "cliente.id": String(cuenta._id), estado: "anulado", metodo: "yape", "pago.falta": true,
    });
    return { select() { return this; }, sort() { return this; }, lean: async () => faltas };
  });
  for (const coleccion of [Administrador, Usuario]) {
    t.mock.method(coleccion, "findById", () => ({ select: async () => coleccion === modelo ? cuenta : null }));
  }
  t.mock.method(Sesion.prototype, "save", async function () { return this; });
  t.mock.method(Sesion, "exists", async () => true);
  return cuenta;
}

async function consultar(token, cookie = false) {
  const req = cookie ? { cookies: { authToken: token } } : { headers: { authorization: "Bearer " + token } };
  const res = { status(code) { this.code = code; return this; }, json() {} };
  await authMiddleware(req, res, () => sesionVigente(req, res, () => {
    adminMiddleware(req, res, () => { res.code = 200; });
  }));
  return { code: res.code, user: req.user };
}

test("Los usuarios antiguos de la colección Usuario siguen siendo clientes", async (t) => {
  const cuenta = simularCuenta(t, Usuario);
  const sesion = await authService.login(datos);
  assert.equal(sesion.user.rol, "CLIENTE");
  const { code, user } = await consultar(sesion.accessToken);
  assert.equal(code, 403);
  assert.equal(user.id, String(cuenta._id));
  assert.equal(user.nombre, datos.nombre);
  assert.equal(user.correo, datos.correo);
  assert.equal(user.rol, "CLIENTE");
  assert.equal(Sesion.exists.mock.callCount(), 1);
});

test("El acceso administrativo depende de una cuenta activa y una sesión vigente", async (t) => {
  const cuenta = simularCuenta(t, Administrador);
  const sesion = await authService.login(datos);
  assert.equal((await consultar(sesion.accessToken, true)).code, 200);
  assert.equal((await consultar(sesion.refreshToken)).code, 401);
  cuenta.rol = "CLIENTE";
  assert.equal((await consultar(sesion.accessToken)).code, 401);
  cuenta.rol = "ADMINISTRATOR";
  Sesion.exists.mock.mockImplementation(async () => null);
  assert.equal((await consultar(sesion.accessToken)).code, 401);
});

test("Rotar el token mantiene el vínculo con la sesión que se cierra mediante Bearer", async (t) => {
  const cuenta = simularCuenta(t, Usuario);
  const sesion = await authService.login(datos);
  const registro = Sesion.prototype.save.mock.calls[0].this;
  t.mock.method(Sesion, "updateOne", async (filtro, cambios) => {
    if (filtro.refreshToken !== registro.refreshToken) return { matchedCount: 0 };
    registro.refreshToken = cambios.$set.refreshToken;
    return { matchedCount: 1 };
  });
  const rotada = await authService.refrescarToken(sesion);
  assert.ok(rotada.refreshToken !== sesion.refreshToken);
  await assert.rejects(authService.refrescarToken(sesion), { status: 401 });
  const borrar = t.mock.method(Sesion, "deleteMany", async () => ({}));
  await authService.logout({ accessToken: rotada.accessToken });
  assert.deepEqual(borrar.mock.calls[0].arguments[0].$or, [
    { _id: String(registro._id), userId: String(cuenta._id) },
  ]);
});

test("Al cambiar la contraseña se cierran todas las sesiones de esa cuenta", async (t) => {
  const cuenta = new Usuario(datos);
  const consulta = valor => ({ select() { return this; }, lean: async () => valor });
  t.mock.method(Administrador, "findOne", () => consulta(null));
  t.mock.method(Usuario, "findOne", () => consulta(cuenta));
  const consumir = t.mock.method(CodigoContacto, "updateOne", async () => ({ modifiedCount: 1 }));
  const cambiar = t.mock.method(Usuario, "updateOne", async () => ({ modifiedCount: 1 }));
  const borrar = t.mock.method(Sesion, "deleteMany", async () => ({}));
  const permiso = "1".repeat(64);
  await authService.restablecerContraseña({ correo: cuenta.correo, permiso, nuevaContrasena: "NuevaClave1" });
  assert.notEqual(consumir.mock.calls[0].arguments[0].permiso, permiso);
  assert.equal(cambiar.mock.callCount(), 1);
  const [filtro, cambio] = cambiar.mock.calls[0].arguments;
  assert.deepEqual(filtro, { _id: cuenta._id, correo: cuenta.correo, contraseña: datos.contraseña });
  assert.ok(await argon2.verify(cambio.$set.contraseña, "NuevaClave1"));
  assert.deepEqual(borrar.mock.calls[0].arguments[0], { userId: cuenta._id });
});

test("Las faltas se calculan por pedido y el tercer aviso impide entrar o renovar una sesión", async t => {
  const faltas = [];
  const titular = simularCuenta(t, Usuario, faltas);
  const sesion = await authService.login(datos);
  for (let i = 0; i < 3; i++) {
    const { user } = await consultar(sesion.accessToken);
    assert.equal(user.cuenta.porcentaje, [100, 67, 33][i]);
    assert.equal(user.cuenta.restantes, 3 - i);
    assert.equal(user.cuenta.sinLeer, Math.min(i, 1));
    titular.faltasLeidas = faltas.map(f => f.codigo);
    faltas.push({ codigo: String(i).repeat(32), pago: { motivo: "Operación inválida", fechaAnulacion: new Date() } });
  }
  const bloqueo = { status: 403, code: "CUENTA_BLOQUEADA" };
  await assert.rejects(authService.login(datos), bloqueo);
  await assert.rejects(authService.refrescarToken(sesion), bloqueo);
  const resultado = await consultar(sesion.accessToken);
  assert.equal(resultado.code, 403);
  assert.equal(resultado.user, undefined);
  assert.equal(Sesion.prototype.save.mock.callCount(), 1);
});

test("El bloqueo manual solo se comunica a quien presenta una clave válida", async t => {
  const titular = simularCuenta(t, Usuario);
  titular.bloqueoManual = { fecha: new Date(), administrador: titular._id, motivo: "Pago sin sustento" };
  titular.comparePassword.mock.mockImplementation(async () => false);
  assert.equal((await authService.login(datos)).error, "INVALID_CREDENTIALS");
  assert.equal(Pedido.find.mock.callCount(), 0);
  titular.comparePassword.mock.mockImplementation(async () => true);
  await assert.rejects(authService.login(datos), err => {
    assert.equal(err.code, "CUENTA_BLOQUEADA");
    assert.equal(err.cuenta.manual, true);
    assert.equal(err.cuenta.historial, undefined);
    assert.equal(err.cuenta.faltas, 0);
    return true;
  });
  assert.equal(Sesion.prototype.save.mock.callCount(), 0);
});
