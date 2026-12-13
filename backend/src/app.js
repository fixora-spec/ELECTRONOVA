import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoSanitize from "express-mongo-sanitize";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { apiLimiter } from "./middlewares/rateLimiter.middleware.js";
import { authRoutes } from "./routes/auth.routes.js";
import { productosRoutes } from "./routes/productos.routes.js";
import { pedidosRoutes } from "./routes/pedidos.routes.js";
import { mensajesRoutes } from "./routes/mensajes.routes.js";
import { categoriasRoutes } from "./routes/categorias.routes.js";
import { empresaRoutes } from "./routes/empresa.routes.js";
import { usuariosRoutes } from "./routes/usuarios.routes.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const distCliente = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
const dominioRailway = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
const origenRailway = dominioRailway ? `https://${dominioRailway}` : undefined;
// La boleta también necesita un enlace absoluto al detalle del pedido.
if (!process.env.FRONTEND_URL && origenRailway) process.env.FRONTEND_URL = origenRailway;

function crearApi(produccion) {
  const api = express.Router();
  const origenes = [process.env.ALLOWED_ORIGIN, process.env.FRONTEND_URL, origenRailway]
    .filter(Boolean).map(url => url.trim().replace(/\/+$/, ""));

  api.use(cors({
    origin: (origin, callback) => {
      const local = !produccion && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      if (!origin || origenes.includes(origin) || local) return callback(null, true);
      return callback(Object.assign(new Error("Origen no admitido."), { status: 403 }));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Electronova"],
    credentials: true,
  }));
  api.use(apiLimiter);
  api.use(express.json({ limit: "10mb" }));
  api.use(express.urlencoded({ extended: true, limit: "10mb" }));
  api.use(cookieParser());
  api.use((req, res, next) => {
    if (req.body && typeof req.body === "object") mongoSanitize.sanitize(req.body);
    if (req.params && typeof req.params === "object") mongoSanitize.sanitize(req.params);
    if (req.query && typeof req.query === "object") mongoSanitize.sanitize(req.query);
    next();
  });

  api.get("/", (_req, res) => res.json({ message: "API ELECTRONOVA operativa" }));
  api.use("/auth", authRoutes);
  api.post("/refresh", authRoutes);
  api.use("/productos", productosRoutes);
  api.use("/pedidos", pedidosRoutes);
  api.use("/mensajes", mensajesRoutes);
  api.use("/categorias", categoriasRoutes);
  api.use("/empresa", empresaRoutes);
  api.use("/usuarios", usuariosRoutes);
  return api;
}

function noEncontrado(req, res) {
  res.status(404).json({
    error: "Not Found",
    message: `La ruta '${req.originalUrl}' no existe.`,
  });
}

export function crearApp({ dist = distCliente, produccion = process.env.NODE_ENV === "production" } = {}) {
  const app = express();
  const indice = join(dist, "index.html");
  const servirWeb = produccion && existsSync(indice);
  app.disable("x-powered-by");
  if (produccion && (dominioRailway || process.env.RAILWAY_ENVIRONMENT_ID)) {
    app.set("trust proxy", 1);
  }
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: servirWeb ? {
      directives: {
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        frameSrc: ["https://maps.google.com", "https://www.google.com"],
      },
    } : false,
  }));
  app.get("/healthz", (_req, res) => res.set("Cache-Control", "no-store").json({ ok: true }));
  const disponible = () => app.locals.disponible?.() ?? true;
  app.get("/readyz", (_req, res) => {
    const ok = disponible();
    res.set("Cache-Control", "no-store").status(ok ? 200 : 503).json({ ok });
  });
  app.use((req, res, next) => {
    if (disponible()) return next();
    res.status(503).set({ "Cache-Control": "no-store", "Retry-After": "30" });
    if (req.path.startsWith("/api") || !req.accepts("html")) {
      return res.json({ message: "La tienda está en mantenimiento. Vuelve a intentarlo en unos minutos." });
    }
    res.send(`<!doctype html><html lang="es"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex"><title>ELECTRONOVA</title>
      <style>body{margin:0;background:#0c294b;color:white;display:grid;place-items:center;min-height:100svh;font:1rem system-ui}
      main{padding:2rem}strong{color:#ffce1a;letter-spacing:.12em}h1{font-size:clamp(1.8rem,4vw,3rem)}
      a{display:inline-block;padding:.75rem 1rem;background:#ffce1a;border-radius:.5rem;color:#0c294b;text-decoration:none;font-weight:bold}</style>
      <main><strong>ELECTRONOVA</strong><h1>Estamos preparando la tienda</h1>
      <p>Vuelve a intentarlo en unos minutos.</p><a href="/">Volver a cargar</a></main></html>`);
  });

  // Una ruta desconocida de la API nunca debe devolver el HTML de React.
  const api = crearApi(produccion);
  app.use("/api", api, noEncontrado);
  if (servirWeb) {
    app.use(express.static(dist, { index: false, redirect: false }));
    app.get(/^(?!\/assets(?:\/|$))[^.]*$/, (req, res, next) => {
      if (!req.accepts("html")) return next();
      res.set("Cache-Control", "no-cache").sendFile(indice);
    });
  } else {
    // Con el cliente en Vite o en otro servidor se conservan los alias originales.
    app.use(api);
  }
  app.use(noEncontrado);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    console.error("[API]", err.name, err.status || 500);
    if (err.status) {
      return res.status(err.status).json({ message: err.type === "entity.parse.failed" ? "JSON inválido." : err.message });
    }
    if (err.name === "MulterError") {
      return res.status(400).json({ message: err.message });
    }
    return res.status(500).json({ message: "Error desconocido" });
  });
  return app;
}

export const app = crearApp();
export default app;
