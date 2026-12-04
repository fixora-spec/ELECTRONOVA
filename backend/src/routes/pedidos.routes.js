import { Router } from "express";
import { crearPedido, obtenerPedido, obtenerPdfPedido, aceptarPedido, listarPedidosRecientes } from "../controllers/pedidos.controller.js";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";
import { pedidosLimiter } from "../middlewares/rateLimiter.middleware.js";

const pedidosRoutes = Router();

pedidosRoutes.param("codigo", (req, res, next, valor) => {
  if (!/^[a-f\d]{32}$/i.test(valor)) return res.status(404).json({ message: "No se encontró el pedido." });
  req.params.codigo = valor.toLowerCase();
  next();
});

pedidosRoutes.post(["/borrador", "/"], pedidosLimiter, crearPedido);
pedidosRoutes.get("/recientes", authMiddleware, adminMiddleware, listarPedidosRecientes);
pedidosRoutes.get("/:codigo", obtenerPedido);
pedidosRoutes.get("/:codigo/pdf", obtenerPdfPedido);
pedidosRoutes.post(["/:codigo/enviar-pdf", "/:codigo/aceptar"], pedidosLimiter, aceptarPedido);

export { pedidosRoutes };
