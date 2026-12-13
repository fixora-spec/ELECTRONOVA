import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoSanitize from "express-mongo-sanitize";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

import { apiLimiter } from "./middlewares/rateLimiter.middleware.js";
import { authRoutes } from "./routes/auth.routes.js";
import { productosRoutes } from "./routes/productos.routes.js";
import { pedidosRoutes } from "./routes/pedidos.routes.js";
import { mensajesRoutes } from "./routes/mensajes.routes.js";
import { categoriasRoutes } from "./routes/categorias.routes.js";
import { empresaRoutes } from "./routes/empresa.routes.js";
import { usuariosRoutes } from "./routes/usuarios.routes.js";

// Configuración inicial
dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const app = express();
app.disable("x-powered-by");

// Seguridad y CORS
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false,
  })
);

const allowedOrigins = [
  process.env.ALLOWED_ORIGIN,
  process.env.FRONTEND_URL,
  ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"]),
].filter(Boolean).map(url => url.replace(/\/+$/, ""));

const esDevLocal = (origin) => process.env.NODE_ENV !== "production" &&
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || esDevLocal(origin)) {
        return callback(null, true);
      }
      return callback(Object.assign(new Error("Origen no admitido."), { status: 403 }));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Electronova"],
    credentials: true,
  })
);

// Middlewares globales
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

app.use((req, res, next) => {
  try {
    if (req.body && typeof req.body === "object") mongoSanitize.sanitize(req.body);
    if (req.params && typeof req.params === "object") mongoSanitize.sanitize(req.params);
    if (req.query && typeof req.query === "object") mongoSanitize.sanitize(req.query);
    next();
  } catch (error) {
    next(error);
  }
});

app.use(apiLimiter);

// Rutas
app.get("/", (req, res) => {
  res.status(200).json({ message: "API ELECTRONOVA operativa" });
});

app.use(["/auth", "/api/auth"], authRoutes);
app.use(["/refresh", "/api/refresh"], (req, res, next) => {
  req.url = "/refresh";
  authRoutes(req, res, next);
});
app.use(["/productos", "/api/productos"], productosRoutes);
app.use(["/pedidos", "/api/pedidos"], pedidosRoutes);
app.use(["/mensajes", "/api/mensajes"], mensajesRoutes);
app.use(["/categorias", "/api/categorias"], categoriasRoutes);
app.use(["/empresa", "/api/empresa"], empresaRoutes);
app.use(["/usuarios", "/api/usuarios"], usuariosRoutes);

// Manejo de errores
app.use((req, res) => {
  res.status(404).json({
    error: "Not Found",
    message: `La ruta '${req.originalUrl}' no existe.`,
  });
});

app.use((err, req, res, next) => {
  console.error("[API]", err.name, err.status || 500);
  if (err.status) {
    return res.status(err.status).json({ message: err.type === "entity.parse.failed" ? "JSON inválido." : err.message });
  }
  if (err.name === "MulterError") {
    return res.status(400).json({ message: err.message });
  }
  return res.status(500).json({
    message: "Error desconocido",

  });
});

export { app };
export default app;
