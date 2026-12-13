import { limpiarSoporte } from "../services/soporte.service.js";
import * as z from "zod";
import { tokenAccesoDe } from "../middlewares/auth.middleware.js";
import { responderBloqueo } from "../services/cuenta.service.js";
import { authService } from "../services/auth.service.js";
import { registerUserSchema, loginUserSchema, passwordNueva } from "../schemas/auth.schema.js";

// Mantiene el contrato Bearer para clientes de API ajenos al navegador.
// La interfaz web solo recibe el perfil y cookies HttpOnly.
const tokensParaApi = (req, tokens) => (req.get("Origin") || req.get("Sec-Fetch-Site")) ? {} : {
  accessToken: tokens.accessToken, jwtToken: tokens.jwtToken, refreshToken: tokens.refreshToken,
};

// Opciones de cookies
const getRefreshTokenCookieOptions = (maxAge) => {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    maxAge,
    path: "/",
  };
};

const getAuthTokenCookieOptions = () => {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    maxAge: 15 * 60 * 1000,
    path: "/",
  };
};

const correoNormalizado = z.string().trim().max(150).email("Ingresa un correo válido.").toLowerCase();
const datosCorreo = z.object({ correo: correoNormalizado });
const reto = z.object({
  solicitud: z.string().regex(/^[a-f0-9]{32}$/),
  pin: z.string().regex(/^\d{10}$/),
});
const verificacion = datosCorreo.extend(reto.shape);
const cambio = datosCorreo.extend({
  permiso: z.string().regex(/^[a-f0-9]{64}$/),
  nuevaContrasena: passwordNueva,
});

function validar(esquema, entrada, mensaje) {
  const resultado = esquema.safeParse(entrada);
  if (!resultado.success) {
    throw Object.assign(new Error(mensaje || resultado.error.issues[0].message), { status: 400 });
  }
  return resultado.data;
}

// Ambas etapas validan y normalizan el mismo conjunto de campos obligatorios.
function datosRegistro(cuerpo) {
  const d = cuerpo || {};
  const nombres = d.nombres ?? d.firstname;
  const apellidos = d.apellidos ?? d.lastname;
  const confirmarContraseña = d.confirmarContraseña ?? d.rePassword;
  if (typeof nombres !== "string" || typeof apellidos !== "string" || !confirmarContraseña) {
    throw Object.assign(new Error("Completa tus nombres, apellidos y la confirmación de tu contraseña."), { status: 400 });
  }
  return validar(registerUserSchema, {
    nombres: nombres.trim(), apellidos: apellidos.trim(),
    correo: validar(correoNormalizado, d.correo ?? d.email, "Ingresa un correo válido."),
    contraseña: d.contraseña ?? d.password ?? d.contrasena, confirmarContraseña,
    rol: d.rol, gender: d.gender, birthdate: d.birthdate,
  });
}

const solicitarRegistro = async (req, res) => {
  const respuesta = await authService.solicitarRegistro(datosRegistro(req.body));
  return res.status(202).json(respuesta);
};

const register = async (req, res) => {
  const datos = datosRegistro(req.body);
  const confirmacion = validar(reto, req.body, "Verifica tu correo con el código de 10 dígitos.");
  const nuevo = await authService.register({
    ...datos, ...confirmacion, browser: req.headers["user-agent"] || "", ip: req.ip || "",
  });
  limpiarSoporte(res);
  res.cookie("authToken", nuevo.accessToken, getAuthTokenCookieOptions());
  res.cookie("refreshToken", nuevo.refreshToken, getRefreshTokenCookieOptions(nuevo.refreshMaxAge));
  return res.status(201).json({
    message: "Registro exitoso. ¡Bienvenido a ELECTRONOVA!",
    ...tokensParaApi(req, nuevo), user: nuevo.user,
  });
};

// Inicio de sesión
const login = async (req, res) => {
  const { email, password, correo, contraseña, contrasena, recordarme } = req.body || {};
  const resolvedEmail = email || correo;
  const resolvedPassword = password || contraseña || contrasena;

  try {
    await loginUserSchema.parseAsync({
      email: resolvedEmail,
      password: resolvedPassword,
      correo: resolvedEmail,
      contraseña: resolvedPassword,
      recordarme: Boolean(recordarme),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.json({ issues: error.issues });
    }
    throw error;
  }

  let result;
  try {
    result = await authService.login({
      email: resolvedEmail,
      password: resolvedPassword,
      recordarme: Boolean(recordarme),
      browser: req.headers["user-agent"] || "",
      ip: req.ip || "",
    });
  } catch (error) {
    if (error.code === "CUENTA_BLOQUEADA") return responderBloqueo(error, res);
    throw error;
  }

  if (result.error === "INVALID_CREDENTIALS") {
    return res.json({
      issues: [
        {
          expected: "any",
          code: "any",
          path: ["email"],
          message: "Email y/o contraseña incorrectos",
        },
      ],
    });
  }

  const { user, jwtToken, refreshToken, accessToken } = result;
  limpiarSoporte(res);
  const tokenFinal = accessToken || jwtToken;

  res.cookie("authToken", tokenFinal, getAuthTokenCookieOptions());
  res.cookie("refreshToken", refreshToken, getRefreshTokenCookieOptions(result.refreshMaxAge));

  const nombreMostrar = (user.nombres ? `${user.nombres} ${user.apellidos || ""}`.trim() : user.correo).trim();

  return res.json({
    message: `Bienvenido, ${nombreMostrar}`,
    ...tokensParaApi(req, result),
    user,
  });
};

// Renovación de tokens (Refresh Token)
const refresh = async (req, res) => {
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

  if (!refreshToken) {
    return res.status(401).json({ message: "No autorizado. Refresh token no encontrado." });
  }

  try {
    const result = await authService.refrescarToken({
      refreshToken,
      browser: req.headers["user-agent"] || "",
      ip: req.ip || "",
    });

    res.cookie("authToken", result.accessToken, getAuthTokenCookieOptions());
    res.cookie("refreshToken", result.refreshToken, getRefreshTokenCookieOptions(result.refreshMaxAge));

    return res.json({
      message: "Token renovado exitosamente",
      ...tokensParaApi(req, result),
      user: result.user,
    });
  } catch (error) {
    if (error.code === "CUENTA_BLOQUEADA") return responderBloqueo(error, res);
    res.clearCookie("authToken", { path: "/" });
    res.clearCookie("refreshToken", { path: "/" });
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "No se pudo renovar la sesión.",
    });
  }
};

// Cierre de sesión
const logout = async (req, res) => {
  limpiarSoporte(res);
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
  const accessToken = tokenAccesoDe(req);

  res.clearCookie("authToken", { path: "/" });
  res.clearCookie("refreshToken", { path: "/" });

  try {
    await authService.logout({ refreshToken, accessToken });
  } catch {
    return res.status(500).json({ message: "No se pudo cerrar la sesión en el servidor." });
  }

  return res.json({ message: "Sesión cerrada correctamente" });
};

// Perfil de usuario autenticado
const getProfile = (req, res) => {
  const { _id, nombres, apellidos, correo, rol } = req.user;
  const user = { _id, nombres, apellidos, correo, rol };
  return res.json({
    message: "Perfil obtenido exitosamente.",
    user,
    admin: req.admin ? user : null,
  });
};

// La recuperación no incluye códigos ni permisos en las URL.
const forgotPassword = async (req, res) => {
  const correo = validar(correoNormalizado, req.body?.correo ?? req.body?.email, "Ingresa un correo válido.");
  return res.status(202).json(await authService.solicitarRecuperacion(correo));
};

const verificarRecuperacion = async (req, res) => {
  const datos = validar(verificacion, req.body, "Escribe el código de 10 dígitos que solicitaste.");
  return res.json(await authService.verificarRecuperacion(datos));
};

const resetPassword = async (req, res) => {
  const datos = validar(cambio, req.body, "Verifica el código y revisa el formato de la nueva contraseña.");
  await authService.restablecerContraseña(datos);
  return res.json({ message: "Contraseña actualizada. Vuelve a iniciar sesión." });
};

const claveAdmin = z.object({
  actual: z.string().min(5).max(30),
  nueva: z.string().min(12).max(30).regex(/\p{L}/u).regex(/[0-9]/)
    .refine(valor => valor.trim() === valor && !/[\u0000-\u001f\u007f]/.test(valor)),
  confirmar: z.string().max(30),
}).strict();

export async function cambiarClaveAdmin(req, res) {
  if (req.get("X-Electronova") !== "admin" || !req.is("application/json")) {
    return res.status(403).json({ message: "Solicitud no admitida." });
  }
  const { actual, nueva, confirmar } = validar(claveAdmin, req.body,
    "Revisa la contraseña actual y usa una nueva de 12 a 30 caracteres con al menos una letra y un número.");
  if (nueva !== confirmar) return res.status(400).json({ message: "Las contraseñas no coinciden." });
  if (nueva === actual) return res.status(400).json({ message: "Elige una contraseña distinta de la actual." });
  await authService.cambiarClaveAdmin(req.admin.id, actual, nueva);
  res.clearCookie("authToken", { path: "/" });
  res.clearCookie("refreshToken", { path: "/" });
  return res.json({ message: "Contraseña actualizada. Vuelve a iniciar sesión." });
}

const authController = {
  solicitarRegistro,
  register,
  login,
  refresh,
  logout,
  getProfile,
  forgotPassword,
  verificarRecuperacion,
  resetPassword,
};

export {
  authController,
  solicitarRegistro,
  register,
  login,
  refresh,
  logout,
  getProfile,
  forgotPassword,
  verificarRecuperacion,
  resetPassword,
};
