import jwt from "jsonwebtoken";
import { createHash, randomUUID } from "node:crypto";
import { passwordNueva } from "../schemas/auth.schema.js";
import { obtenerSecretoJwt } from "../config/jwt.js";
import dns from "node:dns/promises";
import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { camposCuenta, comprobarAccesoCliente } from "./cuenta.service.js";
import { Sesion } from "../models/Sesion.js";
import argon2 from "argon2";
import {
  solicitarReto, consumirReto, vinculoCuenta, consumirPermiso, permisoInvalido,
} from "./codigosCorreo.service.js";

// Listas de dominios de correo
const DOMINIOS_TEMPORALES = new Set([
  "olipii.com",
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "maildrop.cc",
  "dispostable.com",
  "fakeinbox.com",
  "throwawaymail.com",
  "mohmal.com",
  "emailondeck.com",
]);

const DOMINIOS_CONFIABLES = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.es",
  "outlook.com",
  "outlook.es",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.es",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "electronova.com",
  "unc.edu.pe",
  "example.com",
  "test.com",
]);

// Utilidades de validación y formato
async function verificarCorreoExistente(email) {
  const partes = String(email || "").toLowerCase().trim().split("@");
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    return { valido: false, motivo: "El formato del correo electrónico no es válido" };
  }

  const [usuarioLocal, dominio] = partes;

  if (usuarioLocal.length < 2 || !dominio.includes(".")) {
    return { valido: false, motivo: "El correo electrónico ingresado no es válido" };
  }

  if (DOMINIOS_TEMPORALES.has(dominio)) {
    return { valido: false, motivo: "No se permiten correos temporales o desechables. Usa un correo real" };
  }

  if (DOMINIOS_CONFIABLES.has(dominio)) {
    return { valido: true };
  }

  try {
    const mxRecords = await Promise.race([
      dns.resolveMx(dominio),
      new Promise((_, reject) => setTimeout(() => reject(new Error("DNS_TIMEOUT")), 2500)),
    ]);
    if (!mxRecords || mxRecords.length === 0) {
      return { valido: false, motivo: "El dominio del correo electrónico no existe o no puede recibir mensajes" };
    }
    const tieneServidorValido = mxRecords.some((r) => r && r.exchange && r.exchange.trim() !== "" && r.exchange !== ".");
    if (!tieneServidorValido) {
      return { valido: false, motivo: "El correo electrónico ingresado no cuenta con un servidor de correo válido" };
    }
    return { valido: true };
  } catch (err) {
    if (["ENOTFOUND", "ENODATA", "ESERVFAIL", "EBADNAME"].includes(err.code)) {
      return { valido: false, motivo: "El dominio del correo electrónico no existe. Ingresa un correo real" };
    }
    return { valido: true };
  }
}

const capitalizarTexto = (texto = "") =>
  String(texto)
    .trim()
    .replace(/\s{2,}/g, " ")
    .replace(
      /(^|\s)([a-záéíóúñüA-ZÁÉÍÓÚÑÜ])([a-záéíóúñüA-ZÁÉÍÓÚÑÜ]*)/g,
      (_, espacio, primera, resto) => `${espacio}${primera.toUpperCase()}${resto.toLowerCase()}`
    );

const esAdministrador = (cuenta) =>
  ["ADMIN", "ADMINISTRATOR", "ADMINISTRADOR"].includes(String(cuenta?.rol).toUpperCase());

const formatearCredenciales = (cuenta, rol) => ({
  _id: cuenta._id,
  nombres: cuenta.nombres || cuenta.firstname || cuenta.nombre || "",
  apellidos: cuenta.apellidos || cuenta.lastname || "",
  correo: cuenta.correo,
  rol,
});

const huella = token => createHash("sha256").update(token).digest("hex");

const generarTokens = (user, sid, recordarme, versionAcceso = 0) => {
  const secret = obtenerSecretoJwt();
  const base = { id: String(user._id), sid: String(sid), rol: user.rol, versionAcceso };
  const segundos = (recordarme ? 30 : 7) * 24 * 60 * 60;
  const accessToken = jwt.sign(
    { ...base, correo: user.correo, type: "access" }, secret, { expiresIn: "15m" }
  );
  const refreshToken = jwt.sign(
    { ...base, type: "refresh", recordarme }, secret, { expiresIn: segundos, jwtid: randomUUID() }
  );
  return { accessToken, jwtToken: accessToken, refreshToken, user, refreshMaxAge: segundos * 1000 };
};

const crearSesionYTokens = async ({ cuenta, rolStr, recordarme = false, browser, ip }) => {
  const sesion = new Sesion({ userId: cuenta._id, browser, ip });
  const version = rolStr === "ADMINISTRATOR" ? cuenta.versionAcceso : cuenta.desbloqueos?.length;
  const tokens = generarTokens(formatearCredenciales(cuenta, rolStr), sesion._id, recordarme, version);
  sesion.refreshToken = huella(tokens.refreshToken);
  sesion.expiresAt = new Date(Date.now() + tokens.refreshMaxAge);
  await sesion.save();
  return tokens;
};

const sesionInvalida = () => Object.assign(new Error("Sesión inválida o expirada."), { status: 401 });

export function verificarToken(token, tipo) {
  const secret = obtenerSecretoJwt();
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    throw sesionInvalida();
  }
  if (payload.type !== tipo || !["CLIENTE", "ADMINISTRATOR"].includes(payload.rol)
      || !/^[a-f0-9]{24}$/i.test(payload.id) || !/^[a-f0-9]{24}$/i.test(payload.sid)) {
    throw sesionInvalida();
  }
  return payload;
}

// Cada token queda vinculado a una sesión concreta, incluso después de renovar.
const filtroSesion = ({ sid, id }) => ({
  _id: sid, userId: id, isRevoked: { $ne: true }, expiresAt: { $gt: new Date() },
});

// Un registro en espera no crea un usuario ni guarda sus datos de formulario.
// El HMAC del código queda vinculado a los mismos datos que se confirmarán.
const vinculoRegistro = datos => [
  datos.nombres, datos.apellidos, datos.contraseña, datos.gender || "", datos.birthdate || "",
];
const correoOcupado = () => Object.assign(
  new Error("Este correo ya está registrado. Inicia sesión o recupera tu contraseña."), { status: 409 }
);

async function comprobarDisponibilidad(correo) {
  const encontrados = await Promise.all([Administrador.exists({ correo }), Usuario.exists({ correo })]);
  if (encontrados.some(Boolean)) throw correoOcupado();
}

async function cuentaRecuperable(correo) {
  const [admin, cliente] = await Promise.all([
    Administrador.findOne({ correo }).select("_id nombre contraseña rol").lean(),
    Usuario.findOne({ correo }).select("_id nombre nombres contraseña +desbloqueos").lean(),
  ]);
  if (admin) return esAdministrador(admin) ? { modelo: Administrador, cuenta: admin } : null;
  return cliente ? { modelo: Usuario, cuenta: cliente } : null;
}

// Servicio de autenticación
const authService = {
  async solicitarRegistro(datos) {
    await comprobarDisponibilidad(datos.correo);
    const verificacion = await verificarCorreoExistente(datos.correo);
    if (!verificacion.valido) throw Object.assign(new Error(verificacion.motivo), { status: 400 });
    return solicitarReto({
      tipo: "registro", correo: datos.correo, nombre: capitalizarTexto(datos.nombres),
      vinculo: vinculoRegistro(datos),
    });
  },

  async register(datos) {
    const { correo, solicitud, pin, contraseña, gender, birthdate } = datos;
    await consumirReto({ tipo: "registro", correo, solicitud, pin, vinculo: vinculoRegistro(datos) });
    await comprobarDisponibilidad(correo);
    const nombres = capitalizarTexto(datos.nombres);
    const apellidos = capitalizarTexto(datos.apellidos);
    const nuevoUsuario = new Usuario({
      nombre: [nombres, apellidos].join(" "), nombres, apellidos, firstname: nombres, lastname: apellidos,
      gender, birthdate, correo, contraseña, rol: "CLIENTE",
    });
    try {
      await nuevoUsuario.save();
    } catch (error) {
      if (error.code === 11000) throw correoOcupado();
      throw error;
    }
    return crearSesionYTokens({
      cuenta: nuevoUsuario, rolStr: "CLIENTE", browser: datos.browser || "", ip: datos.ip || "",
    });
  },

  async login(credenciales, passwordParam, recordarmeParam = false) {
    const esObjeto = typeof credenciales === "object" && credenciales !== null;
    const email = (esObjeto ? credenciales.email || credenciales.correo : credenciales || "")
      .toLowerCase()
      .trim();
    const password = esObjeto ? credenciales.password || credenciales.contraseña || "" : passwordParam || "";
    const recordarme = Boolean(esObjeto ? credenciales.recordarme : recordarmeParam);
    const browser = esObjeto ? credenciales.browser || "" : "";
    const ip = esObjeto ? credenciales.ip || "" : "";

    const admin = await Administrador.findOne({ correo: email });
    if (admin) {
      if (!esAdministrador(admin) || !(await admin.comparePassword(password))) {
        return { error: "INVALID_CREDENTIALS" };
      }
      return crearSesionYTokens({
        cuenta: admin,
        rolStr: "ADMINISTRATOR",
        recordarme,
        browser,
        ip,
      });
    }

    const usuario = await Usuario.findOne({ correo: email }).select(camposCuenta);
    if (usuario) {
      if (!(await usuario.comparePassword(password))) {
        return { error: "INVALID_CREDENTIALS" };
      }
      await comprobarAccesoCliente(usuario);
      return crearSesionYTokens({
        cuenta: usuario,
        rolStr: "CLIENTE",
        recordarme,
        browser,
        ip,
      });
    }

    return { error: "INVALID_CREDENTIALS" };
  },

  async obtenerPerfil({ id, rol, versionAcceso = 0 }, incluirEstado = false) {
    // El rol firmado identifica la colección. Una cuenta Usuario nunca es administradora.
    const esAdmin = rol === "ADMINISTRATOR";
    const modelo = esAdmin ? Administrador : Usuario;
    const cuenta = await modelo.findById(id).select(esAdmin ? "-contraseña" : "-contraseña " + camposCuenta);
    if (!cuenta || (esAdmin && (!esAdministrador(cuenta) || versionAcceso !== (cuenta.versionAcceso ?? 0)))) {
      throw sesionInvalida();
    }
    const perfil = formatearCredenciales(cuenta, esAdmin ? "ADMINISTRATOR" : "CLIENTE");
    if (!esAdmin) {
      // El desbloqueo invalida tanto el token de acceso como el de renovación
      // en la misma escritura que restablece el saldo, sin reabrir sesiones.
      if (versionAcceso !== (cuenta.desbloqueos?.length ?? 0)) throw sesionInvalida();
      const estado = await comprobarAccesoCliente(cuenta);
      if (incluirEstado) perfil.cuenta = estado;
    }
    return perfil;
  },

  async verificarSesion(payload) {
    if (!await Sesion.exists(filtroSesion(payload))) throw sesionInvalida();
    return authService.obtenerPerfil(payload, true);
  },

  async refrescarToken({ refreshToken, browser = "", ip = "" }) {
    const payload = verificarToken(refreshToken, "refresh");
    const filtro = { ...filtroSesion(payload), refreshToken: huella(refreshToken) };
    // Un token usado o revocado no puede consultar el estado actual de la cuenta.
    if (!await Sesion.exists(filtro)) throw sesionInvalida();
    const user = await authService.obtenerPerfil(payload);
    const tokens = generarTokens(user, payload.sid, payload.recordarme === true, payload.versionAcceso);
    // Solo una petición puede sustituir el token anterior. Nunca se recrea una sesión cerrada.
    const resultado = await Sesion.updateOne(
      filtro,
      { $set: {
        refreshToken: huella(tokens.refreshToken),
        expiresAt: new Date(Date.now() + tokens.refreshMaxAge),
        browser,
        ip,
      } }
    );
    if (!resultado.matchedCount) throw sesionInvalida();
    return tokens;
  },

  async logout({ refreshToken, accessToken }) {
    const filtros = [];
    if (accessToken) {
      try {
        const { id, sid } = verificarToken(accessToken, "access");
        filtros.push({ _id: sid, userId: id });
      } catch (error) {
        if (error.status !== 401) throw error;
      }
    }
    if (typeof refreshToken === "string" && refreshToken) filtros.push({ refreshToken: huella(refreshToken) });
    if (filtros.length) await Sesion.deleteMany({ $or: filtros });
    return { message: "Sesión cerrada correctamente" };
  },

  async solicitarRecuperacion(correo) {
    const registro = await cuentaRecuperable(correo);
    const cuenta = registro?.cuenta;
    return solicitarReto({
      tipo: "recuperacion", correo, nombre: cuenta?.nombres || cuenta?.nombre,
      vinculo: vinculoCuenta(cuenta),
    });
  },

  async verificarRecuperacion({ correo, solicitud, pin }) {
    const registro = await cuentaRecuperable(correo);
    return consumirReto({
      tipo: "recuperacion", correo, solicitud, pin, vinculo: vinculoCuenta(registro?.cuenta),
    });
  },

  async cambiarClaveAdmin(id, actual, nueva) {
    const cuenta = await Administrador.findById(id);
    if (!esAdministrador(cuenta)) throw sesionInvalida();
    if (!await cuenta.comparePassword(actual)) {
      throw Object.assign(new Error("La contraseña actual es incorrecta."), { status: 400 });
    }
    // La misma escritura invalida los tokens emitidos antes del cambio.
    const resultado = await Administrador.updateOne({
      _id: cuenta._id, correo: cuenta.correo, rol: cuenta.rol, contraseña: cuenta.contraseña,
    }, { $set: { contraseña: await argon2.hash(nueva) }, $inc: { versionAcceso: 1 } });
    if (resultado.modifiedCount !== 1) throw sesionInvalida();
    await Sesion.deleteMany({ userId: cuenta._id });
  },

  async restablecerContraseña({ correo, permiso, nuevaContrasena }) {
    const validacion = passwordNueva.safeParse(nuevaContrasena);
    if (!validacion.success) {
      throw Object.assign(new Error(validacion.error.issues[0].message), { status: 400 });
    }
    const registro = await cuentaRecuperable(correo);
    if (!registro) throw permisoInvalido();
    const { modelo, cuenta } = registro;
    await consumirPermiso(correo, vinculoCuenta(cuenta), permiso);
    // updateOne no ejecuta el hook de save. Hashear antes de escribir y exigir
    // que la cuenta conserve la contraseña asociada al permiso.
    const resultado = await modelo.updateOne({
      _id: cuenta._id, correo, contraseña: cuenta.contraseña,
    }, {
      $set: { contraseña: await argon2.hash(nuevaContrasena) },
      ...(modelo === Administrador ? { $inc: { versionAcceso: 1 } } : {}),
    });
    if (resultado.modifiedCount !== 1) throw permisoInvalido();
    await Sesion.deleteMany({ userId: cuenta._id });
  },
};

export { authService };
