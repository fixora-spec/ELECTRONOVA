import rateLimit from "express-rate-limit";
import { Router } from "express";
import {
  solicitarRegistro,
  verificarRecuperacion,
  register,
  login,
  refresh,
  logout,
  getProfile,
  forgotPassword,
  resetPassword,
  cambiarClaveAdmin,
} from "../controllers/auth.controller.js";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";
import { authLimiter } from "../middlewares/rateLimiter.middleware.js";

// Rutas de autenticación
const authRoutes = Router();
authRoutes.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

// Evita activar envíos desde formularios HTML de otros sitios.
authRoutes.use(["/register", "/forgot-password", "/reset-password"], (req, res, next) => {
  if (req.method === "POST" && !req.is("application/json")) {
    return res.status(415).json({ message: "Formato de solicitud no admitido." });
  }
  next();
});

const solicitudesCorreo = rateLimit({
  windowMs: 15 * 60000, limit: 12, standardHeaders: true, legacyHeaders: false,
  message: { message: "Hay muchas solicitudes de correo. Espera unos minutos antes de pedir otro código." },
});
const validacionesCorreo = rateLimit({
  windowMs: 15 * 60000, limit: 40, standardHeaders: true, legacyHeaders: false,
  message: { message: "Demasiados intentos de verificación. Inténtalo en unos minutos." },
});

authRoutes.post("/register/codigo", solicitudesCorreo, solicitarRegistro);
authRoutes.post("/register", validacionesCorreo, register);
authRoutes.post("/login", authLimiter, login);
authRoutes.post("/refresh", refresh);

authRoutes.post("/logout", logout);
authRoutes.delete("/logout", logout);
authRoutes.post("/forgot-password", solicitudesCorreo, forgotPassword);
authRoutes.post("/forgot-password/verificar", validacionesCorreo, verificarRecuperacion);
authRoutes.post("/reset-password", validacionesCorreo, resetPassword);
authRoutes.get("/me", authMiddleware, getProfile);
authRoutes.post("/admin/contrasena", authMiddleware, adminMiddleware, rateLimit({
  windowMs: 15 * 60000,
  limit: process.env.NODE_ENV === "production" ? 6 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => req.admin.id,
  message: { message: "Demasiados intentos. Vuelve a intentarlo en 15 minutos." },
}), cambiarClaveAdmin);

export { authRoutes };
