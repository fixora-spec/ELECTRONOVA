import { readFileSync } from "node:fs";

// Esta ficha contiene únicamente los números públicos de atención.
let numerosPublicos = {};
try {
  const archivo = new URL("../../../frontend/src/config/whatsapp.publico.json", import.meta.url);
  numerosPublicos = JSON.parse(readFileSync(archivo, "utf8"));
} catch (error) {
  // Si se despliega solo el backend se pueden definir los números en su entorno.
  if (error.code !== "ENOENT") throw error;
}

function numeroInternacional(valor) {
  const numero = String(valor ?? "").trim().replace(/[\s()+-]/g, "");
  return /^[1-9]\d{7,14}$/.test(numero) ? numero : "";
}

export function obtenerWhatsAppConsultas() {
  return numeroInternacional(process.env.WHATSAPP_NUMERO_CONSULTAS ?? numerosPublicos.consultas);
}

export function obtenerWhatsAppPedidos() {
  return numeroInternacional(process.env.WHATSAPP_NUMERO_PEDIDOS ?? numerosPublicos.pedidos);
}
