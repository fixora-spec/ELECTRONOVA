import { Router } from "express";
import {
  getProductos,
  searchProductos,
  filterProductos,
  getProductoById,
  createProducto,
  updateProducto,
  deleteProducto,
} from "../controllers/productos.controller.js";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";
import { uploadMiddleware } from "../middlewares/upload.middleware.js";

// Rutas de productos
const productosRoutes = Router();

productosRoutes.get("/", getProductos);
productosRoutes.get("/buscar", searchProductos);
productosRoutes.get("/filtrar", filterProductos);
productosRoutes.get("/:id", getProductoById);

productosRoutes.post(
  "/",
  authMiddleware,
  adminMiddleware,
  uploadMiddleware.array("imagenes", 3),
  createProducto
);

productosRoutes.put(
  "/:id",
  authMiddleware,
  adminMiddleware,
  uploadMiddleware.array("imagenes", 3),
  updateProducto
);

productosRoutes.delete("/:id", authMiddleware, adminMiddleware, deleteProducto);

export { productosRoutes };
