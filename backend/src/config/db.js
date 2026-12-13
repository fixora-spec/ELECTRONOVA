import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

export function direccionMongo(env = process.env) {
  if (env.MONGODB_URI?.trim()) return env.MONGODB_URI.trim();
  if (env.NODE_ENV !== "production") return "mongodb://127.0.0.1:27017/electronova";
  const host = env.ATLAS_HOST?.trim();
  if (!/^[a-z0-9-]+\.[a-z0-9-]+\.mongodb\.net$/i.test(host || "") || !env.ATLAS_PASSWORD) return null;
  const usuario = encodeURIComponent(env.ATLAS_USER?.trim() || "electronova_app");
  const clave = encodeURIComponent(env.ATLAS_PASSWORD);
  return `mongodb+srv://${usuario}:${clave}@${host}/electronova?authSource=admin&retryWrites=true&w=majority&appName=ELECTRONOVA`;
}

export async function connectDB() {
  const destino = direccionMongo();
  if (!destino) throw new Error("Falta la configuración de MongoDB.");
  try {
    await mongoose.connect(destino, { maxPoolSize: 10, serverSelectionTimeoutMS: 12000 });
    console.log("[MongoDB] Conexión establecida.");
  } catch (error) {
    const acceso = [18, 8000].includes(error.code) || [18, 8000].includes(error.cause?.code);
    throw new Error(acceso ? "MongoDB rechazó al usuario. Revisa sus credenciales." :
      "MongoDB no disponible. Revisa el servidor, la lista de IP y el estado del clúster.");
  }
}
