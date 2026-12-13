import { Router } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { pedidosController as ctrl, errorDePedido } from "../controllers/pedidos.controller.js";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";
import { pedidosLimiter } from "../middlewares/rateLimiter.middleware.js";

const pedidosRoutes = Router();
const qr = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, parts: 4, fieldSize: 500 },
});
const limite = (limit, windowMs = 60000, skipSuccessfulRequests = false) => rateLimit({
  windowMs, limit, skipSuccessfulRequests, standardHeaders: true, legacyHeaders: false,
  message: { message: "Hay demasiados intentos. Espera antes de volver a consultar." },
});
const revalidar = limite(8, 15 * 60000, true);
const cliente = (req, res, next) => req.user.rol === "CLIENTE" ? next()
  : res.status(403).json({ message: "Se requiere una cuenta de cliente." });

pedidosRoutes.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
pedidosRoutes.use(authMiddleware);
pedidosRoutes.use((req, res, next) => {
  if (req.method === "POST" && req.get("X-Electronova") !== "pedido") {
    return res.status(403).json({ message: "Solicitud de pedido no admitida." });
  }
  next();
});
pedidosRoutes.param("codigo", (req, res, next, valor) => {
  if (!/^[a-f\d]{32}$/i.test(valor)) return res.status(404).json({ message: "No se encontró el pedido." });
  req.params.codigo = valor.toLowerCase();
  next();
});
pedidosRoutes.get("/configuracion", ctrl.config);
pedidosRoutes.post("/configuracion/yape", adminMiddleware, revalidar, qr.single("archivo"), ctrl.guardarYape);
pedidosRoutes.get("/mios", cliente, ctrl.lista);
pedidosRoutes.get("/avisos", ctrl.avisos);
pedidosRoutes.get("/admin", adminMiddleware, ctrl.lista);
pedidosRoutes.get("/recientes", adminMiddleware, ctrl.recientes);
pedidosRoutes.post("/", cliente, pedidosLimiter, ctrl.crear);
pedidosRoutes.get("/:codigo", ctrl.obtener);
pedidosRoutes.get("/:codigo/pdf", ctrl.pdf);
pedidosRoutes.get("/:codigo/disponible", ctrl.disponible);
pedidosRoutes.post("/:codigo/leer", ctrl.leer);
pedidosRoutes.post("/:codigo/reportar", cliente, limite(15), ctrl.reportar);
pedidosRoutes.post("/:codigo/confirmar", adminMiddleware, revalidar, ctrl.confirmar);
pedidosRoutes.post("/:codigo/anular", adminMiddleware, revalidar, ctrl.anular);
pedidosRoutes.post("/:codigo/bloquear", adminMiddleware, revalidar, ctrl.bloquear);
pedidosRoutes.post("/:codigo/desbloquear", adminMiddleware, limite(8, 15 * 60000, true), ctrl.desbloquear);
pedidosRoutes.post("/:codigo/eliminar-falta", adminMiddleware, revalidar, ctrl.eliminarFalta);
pedidosRoutes.post("/:codigo/eliminar", adminMiddleware, limite(8, 15 * 60000, true), ctrl.eliminar);
pedidosRoutes.use(errorDePedido);

export { pedidosRoutes };
