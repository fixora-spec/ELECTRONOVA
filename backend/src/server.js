import { Pedido } from "./models/Pedido.js";
import { Consulta } from "./models/Consulta.js";
import { CodigoContacto } from "./models/CodigoContacto.js";
import { app } from "./app.js";
import { connectDB } from "./config/db.js";

// Configuración
const PORT = Number(process.env.PORT) || 3000;

// Conexión a base de datos
await connectDB();
await Pedido.createIndexes();
await Consulta.createIndexes();
await CodigoContacto.createIndexes();

// Inicio del servidor
const host = process.argv.includes("--local") ? "127.0.0.1" : "0.0.0.0";
const server = app.listen(PORT, host, () => {
  console.log(`[Servidor] ELECTRONOVA en http://${host === "127.0.0.1" ? host : "localhost"}:${PORT}/`);
});

// Cierre controlado
const handleShutdown = (signal) => {
  console.log(`\n[Servidor] Señal ${signal} recibida. Cerrando...`);
  server.close(() => process.exit(0));
};

process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));
