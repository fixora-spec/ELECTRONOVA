import { Router } from "express";
import { getEmpresa, getWhatsAppEmpresa } from "../controllers/empresa.controller.js";

// Rutas de empresa
const empresaRoutes = Router();

empresaRoutes.get("/", getEmpresa);
empresaRoutes.get("/whatsapp", getWhatsAppEmpresa);

export { empresaRoutes };
