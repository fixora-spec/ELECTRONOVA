import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { normalizarFoto } from "./foto.service.js";
import { camposCuenta, comprobarAccesoCliente } from "./cuenta.service.js";

const camposPerfil = "nombre nombres apellidos firstname lastname correo +fotoPerfil " + camposCuenta;

async function perfil(usuario, estado) {
  if (!usuario) throw Object.assign(new Error("La cuenta ya no está disponible."), { status: 401 });
  return {
    nombres: usuario.nombres || usuario.firstname || usuario.nombre || "",
    apellidos: usuario.apellidos || usuario.lastname || "",
    correo: usuario.correo,
    foto: usuario.fotoPerfil || null,
    cuenta: estado || await comprobarAccesoCliente(usuario),
  };
}

async function actualizar(id, cambios) {
  const usuario = await Usuario.findOneAndUpdate(
    { _id: id, "bloqueoManual.fecha": { $exists: false } },
    cambios,
    { returnDocument: "after", runValidators: true }
  ).select(camposPerfil);
  // Distinguir una cuenta recién bloqueada de una que ya no existe.
  return perfil(usuario || await Usuario.findById(id).select(camposPerfil));
}

export const usuariosService = {
  async listarTodos() {
    const [admins, usuarios] = await Promise.all([
      Administrador.find().select("-contraseña"),
      Usuario.find().select("-contraseña"),
    ]);
    return [...admins, ...usuarios];
  },

  async perfil(cliente) {
    const titular = await Usuario.findById(cliente.id).select(camposPerfil);
    return perfil(titular, cliente.cuenta);
  },

  async guardarPerfil(cliente, datos) {
    const cambios = {};
    if (datos.nombres !== undefined) {
      cambios.nombres = cambios.firstname = datos.nombres;
      cambios.nombre = [datos.nombres, cliente.apellidos].filter(Boolean).join(" ");
    }
    if (datos.foto !== undefined) {
      cambios.fotoPerfil = datos.foto === null ? null : await normalizarFoto(datos.foto, "perfil");
    }
    return actualizar(cliente.id, { $set: cambios });
  },

  async leerFaltas(cliente, codigos) {
    // Solo se aceptan avisos existentes de esta cuenta. Una falta posterior
    // permanece pendiente aunque otra pestaña tenga abierto el perfil anterior.
    const propias = new Set(cliente.cuenta.historial.map(f => f.codigo));
    if (!codigos.every(c => propias.has(c))) {
      throw Object.assign(new Error("El aviso ya no está disponible."), { status: 404 });
    }
    return actualizar(cliente.id, { $addToSet: { faltasLeidas: { $each: codigos } } });
  },
};
