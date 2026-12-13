import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  getUsuarios, getPerfil, guardarPerfil, leerFaltas, errorDePerfil,
} from "../controllers/usuarios.controller.js";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";

const usuariosRoutes = Router();

usuariosRoutes.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
usuariosRoutes.use(authMiddleware);
usuariosRoutes.get("/", adminMiddleware, getUsuarios);

usuariosRoutes.use("/perfil", (req, res, next) => {
  if (req.user.rol !== "CLIENTE") return res.status(403).json({ message: "Se requiere una cuenta de cliente." });
  if (req.method === "POST" && (req.get("X-Electronova") !== "pedido" || !req.is("application/json"))) {
    return res.status(403).json({ message: "Solicitud de perfil no admitida." });
  }
  next();
});

const limitarCambios = rateLimit({
  windowMs: 60000, limit: 12, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => req.user.id,
  message: { message: "Espera un minuto para volver a modificar el perfil." },
});

usuariosRoutes.get("/perfil", getPerfil);
usuariosRoutes.post("/perfil", limitarCambios, guardarPerfil);
usuariosRoutes.post("/perfil/leer", leerFaltas);
usuariosRoutes.use(errorDePerfil);

export { usuariosRoutes };
