import { authService, verificarToken } from "../services/auth.service.js";
import { responderBloqueo } from "../services/cuenta.service.js";

const sesionComprobada = Symbol("sesionComprobada");

export function tokenAccesoDe(req) {
  const cabecera = req.headers?.authorization;
  if (cabecera?.startsWith("Bearer ")) return cabecera.slice(7);
  return req.cookies?.authToken || req.cookies?.accessToken || req.headers?.["x-access-token"];
}

const errorDeSesion = (error, res) => {
  if (error.code === "CUENTA_BLOQUEADA") return responderBloqueo(error, res);
  if (error.status === 401) {
    return res.status(401).json({ message: "Sesión inválida o expirada. Inicia sesión nuevamente." });
  }
  return res.status(500).json({ message: "No se pudo comprobar la sesión." });
};

// Se comprueba también en /auth/me y en las rutas administrativas existentes.
// Al encadenar explícitamente sesionVigente se usa el resultado de la misma petición.
export function authMiddleware(req, res, next) {
  try {
    req.auth = verificarToken(tokenAccesoDe(req), "access");
  } catch (error) {
    return errorDeSesion(error, res);
  }
  return sesionVigente(req, res, next);
}

export async function sesionVigente(req, res, next) {
  if (req[sesionComprobada]) return next();
  if (!req.auth) return res.status(401).json({ message: "Inicia sesión para continuar." });
  try {
    const perfil = await authService.verificarSesion(req.auth);
    req.user = {
      ...perfil,
      id: String(perfil._id),
      nombre: [perfil.nombres, perfil.apellidos].filter(Boolean).join(" ").trim() || perfil.correo,
    };
    req.admin = perfil.rol === "ADMINISTRATOR" ? req.user : null;
    req[sesionComprobada] = true;
  } catch (error) {
    return errorDeSesion(error, res);
  }
  return next();
}

export function adminMiddleware(req, res, next) {
  if (!req[sesionComprobada] || !req.admin) {
    return res.status(403).json({ message: "Acceso denegado. Se requieren permisos de administrador." });
  }
  return next();
}

export const resolverIdAdministrador = (req) => req[sesionComprobada] ? req.admin?.id : undefined;
