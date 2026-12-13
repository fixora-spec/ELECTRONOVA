import { Usuario } from "../models/Usuario.js";

// Leer solo los perfiles de la página autorizada. No se copian fotos personales
// en pedidos, boletas o mensajes. Quitar la foto en el perfil afecta a todos.
export async function conFotos(filas, idDe) {
  const ids = [...new Set(filas.map(fila => String(idDe(fila))).filter(id => /^[0-9a-f]{24}$/i.test(id)))];
  if (!ids.length) return new Map();
  const clientes = await Usuario.find({ _id: { $in: ids } }).select("_id +fotoPerfil").lean();
  return new Map(clientes.filter(c => c.fotoPerfil).map(c => [String(c._id), c.fotoPerfil]));
}
