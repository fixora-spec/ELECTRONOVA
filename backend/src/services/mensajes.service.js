import { createHash, randomBytes } from "node:crypto";
import { Consulta } from "../models/Consulta.js";
import { Administrador } from "../models/Administrador.js";
import { Usuario } from "../models/Usuario.js";
import { estadoCuenta, desbloquearCuenta, eliminarFalta } from "./cuenta.service.js";
import { validarCodigo } from "./codigoContacto.service.js";
import { conFotos } from "./avatares.service.js";
import { normalizarFoto } from "./foto.service.js";

// Los permisos son independientes del código público y del correo declarado.
// En un mismo documento, versión, mensajes y avisos cambian de forma atómica.
const huella = clave => createHash("sha256").update(clave).digest("hex");
const resumen = mensaje => mensaje.replace(/\s+/g, " ").slice(0, 160);
const limiteFotos = 10 * 1024 * 1024;
const error = (status, message) => Object.assign(new Error(message), { status });
const ausente = () => error(404, "No se encontró la consulta o el código es incorrecto.");
const conflicto = () => error(409, "La conversación cambió. Actualiza la consulta antes de volver a enviar.");

function fila(c) {
  const { codigo, tipo, nombre, telefono, correo, motivo, estado, fecha, actualizado,
    version, resumen, conFoto, sinLeer } = c;
  return { codigo, tipo, nombre, telefono, correo, motivo, estado, fecha, actualizado,
    version, resumen, conFoto, sinLeer, invitado: !c.clienteId, verificado: c.verificado === true };
}

async function detalle(c, admin = false) {
  if (!c) throw ausente();
  const conversacion = c.conversacion.map(({ autor, mensaje, fecha, imagen }) =>
    ({ autor, mensaje, fecha, ...(imagen && { imagen }) }));
  const salida = { ...fila(c), conversacion };
  if (admin) {
    const fotos = await conFotos([c], consulta => consulta.clienteId);
    salida.foto = fotos.get(String(c.clienteId)) || null;
    const cuenta = c.tipo === "bloqueo" ? await estadoCuenta(c.clienteId) : null;
    // No mostrar un botón de desbloqueo para un incidente anterior.
    salida.cuenta = cuenta?.bloqueada && cuenta.numeroDesbloqueos !== c.ciclo ? null : cuenta;
  }
  return salida;
}

async function turno(datos, administrador) {
  const imagen = datos.imagen ? await normalizarFoto(datos.imagen, "mensaje") : undefined;
  return { autor: administrador ? "admin" : "cliente", administrador,
    mensaje: datos.mensaje, fecha: new Date(), imagen };
}

async function crear(datos, clienteId, ciclo, verificado = false) {
  if (!clienteId) throw ausente();
  const inicio = await turno(datos);
  try {
    const c = await Consulta.create({
      codigo: randomBytes(16).toString("hex"), tipo: ciclo === undefined ? "contacto" : "bloqueo",
      clienteId, ciclo, verificado,
      nombre: datos.nombre, telefono: datos.telefono, correo: datos.correo, motivo: datos.motivo,
      fecha: inicio.fecha, actualizado: inicio.fecha, resumen: resumen(inicio.mensaje),
      conFoto: Boolean(inicio.imagen), bytesFotos: inicio.imagen?.length || 0, conversacion: [inicio],
    });
    return detalle(c);
  } catch (e) {
    if (e.code === 11000) throw conflicto();
    throw e;
  }
}

export async function crearContacto(datos, usuario) {
  return crear({ ...datos, correo: usuario.correo }, usuario.id);
}

export async function contactoVerificado(datos) {
  const clienteId = await validarCodigo(datos);
  const { codigo, estado } = await crear(datos, clienteId, undefined, true);
  // Verificar el correo no concede acceso a la sesión ni al historial del titular.
  return { codigo, estado };
}

export async function vincular(clave, usuario) {
  // Las conversaciones de versiones anteriores no verificaron el correo.
  // Solo el titular con la clave privada puede incorporarlas a su bandeja.
  const correo = usuario.correo.trim().toLowerCase();
  const c = await Consulta.findOneAndUpdate({
    tipo: "contacto", huella: huella(clave), clienteId: null, correo,
  }, {
    $set: { clienteId: usuario.id }, $unset: { huella: 1 }, $inc: { version: 1 },
  }, { returnDocument: "after" }).select("+conversacion").lean();
  return detalle(c);
}

export async function listar({ page, q, tipo, estado }, clienteId) {
  const filtro = clienteId ? { clienteId } : {};
  if (tipo) filtro.tipo = tipo;
  if (estado) filtro.estado = estado;
  if (q) {
    const expresion = new RegExp(q.replace(/^#/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filtro.$or = ["nombre", "correo", "codigo", "motivo", "telefono"].map(k => ({ [k]: expresion }));
  }
  const n = 12;
  const [total, resultados] = await Promise.all([
    Consulta.countDocuments(filtro),
    Consulta.find(filtro).sort({ actualizado: -1, _id: -1 }).skip(n * (page - 1)).limit(n).lean(),
  ]);
  const fotos = clienteId ? null : await conFotos(resultados, consulta => consulta.clienteId);
  const mensajes = resultados.map(c => fotos ? { ...fila(c), foto: fotos.get(String(c.clienteId)) || null } : fila(c));
  return { mensajes, total, page, totalPages: Math.max(1, Math.ceil(total / n)) };
}

export const avisos = async clienteId => ({
  total: await Consulta.countDocuments(clienteId ? { clienteId, sinLeer: true } : { estado: "pendiente" }),
});

export const porClave = clave => ({ tipo: "contacto", clienteId: null, huella: huella(clave) });
// Cuando el navegador ya tiene la versión actual, comprobar la autorización
// igualmente, sin recuperar de MongoDB el historial y sus imágenes.
async function alDia(filtro, desde) {
  if (!desde) return false;
  const [codigo, version] = desde.split(".");
  return Boolean(await Consulta.exists({ $and: [filtro, { codigo, version: Number(version) }] }));
}

export async function ver(filtro, admin = false, desde) {
  if (await alDia(filtro, desde)) return { sinCambios: true };
  return detalle(await Consulta.findOne(filtro).select("+conversacion").lean(), admin);
}

export async function leer(filtro, version) {
  const marca = await Consulta.updateOne({ ...filtro, version }, { $set: { sinLeer: false } });
  if (!marca.matchedCount) {
    if (!await Consulta.exists(filtro)) throw ausente();
    throw conflicto();
  }
  return { leido: true };
}

export async function responder(filtro, datos, administrador) {
  const actual = await Consulta.findOne(filtro).select("version bytesFotos estado").lean();
  if (!actual) throw ausente();
  if (actual.estado === "cerrado") throw error(409, "La conversación se cerró. Ya no se pueden enviar mensajes.");
  if (actual.version !== datos.version) throw conflicto();
  // Dejar espacio para texto y metadatos por debajo del límite BSON de MongoDB.
  if (actual.version >= 500) throw error(400, "Esta conversación alcanzó el límite de mensajes.");
  const nuevo = await turno(datos, administrador);
  const bytes = nuevo.imagen?.length || 0;
  if (actual.bytesFotos + bytes > limiteFotos) {
    throw error(400, "Se agotó el espacio de adjuntos de esta conversación. Envía el mensaje sin imagen.");
  }
  const c = await Consulta.findOneAndUpdate({ _id: actual._id, version: datos.version, estado: { $ne: "cerrado" } }, {
    $set: { estado: administrador ? "respondido" : "pendiente", sinLeer: !!administrador,
      actualizado: nuevo.fecha, resumen: resumen(nuevo.mensaje), ...(bytes > 0 && { conFoto: true }) },
    $inc: { version: 1, bytesFotos: bytes }, $push: { conversacion: nuevo },
  }, { returnDocument: "after", runValidators: true }).select("+conversacion").lean();
  if (!c) throw conflicto();
  return detalle(c, Boolean(administrador));
}

export async function soporte({ clienteId, ciclo }, datos, desde) {
  const cuenta = await estadoCuenta(clienteId);
  if (!cuenta) throw ausente();
  if (!cuenta.bloqueada) {
    if (datos) throw error(409, "La cuenta ya está activa. Vuelve a iniciar sesión.");
    return { bloqueada: false, consulta: null };
  }
  if (ciclo !== cuenta.numeroDesbloqueos) throw error(401, "Vuelve a ingresar con tus credenciales.");
  const filtro = { clienteId, ciclo, tipo: "bloqueo" };
  if (!datos) {
    if (await alDia(filtro, desde)) return { bloqueada: true, sinCambios: true };
    const c = await Consulta.findOne(filtro).select("+conversacion").lean();
    return { bloqueada: true, consulta: c ? await detalle(c) : null };
  }
  if (datos.version) return responder(filtro, datos);
  const usuario = await Usuario.findById(clienteId).select("nombre correo").lean();
  if (!usuario) throw ausente();
  return crear({ ...datos, nombre: usuario.nombre, correo: usuario.correo, motivo: "Revisión de bloqueo" }, clienteId, ciclo);
}

async function gestionarRevision(codigo, adminId, password, accion, valor) {
  const caso = await Consulta.findOne({ codigo, tipo: "bloqueo" }).select("clienteId ciclo").lean();
  if (!caso?.clienteId || !Number.isInteger(caso.ciclo)) throw ausente();
  await validarAdmin(adminId, password);
  await accion(caso.clienteId, adminId, valor, caso.ciclo);
  // La reactivación es independiente de la respuesta escrita del administrador.
  return ver({ codigo }, true);
}

export const reactivar = (codigo, adminId, { password, oportunidades }) =>
  gestionarRevision(codigo, adminId, password, desbloquearCuenta, oportunidades);

export const retirarFalta = (codigo, adminId, { password, codigoFalta }) =>
  gestionarRevision(codigo, adminId, password, eliminarFalta, codigoFalta);

async function validarAdmin(adminId, password) {
  const admin = await Administrador.findById(adminId);
  if (!admin || !await admin.comparePassword(password)) throw error(403, "Comprueba tu contraseña de administrador.");
}

export async function cerrar(codigo, version) {
  // Una respuesta nueva entre el clic y el cierre impide cerrar sin leerla.
  const c = await Consulta.findOneAndUpdate({ codigo, version, estado: "respondido" }, {
    $set: { estado: "cerrado", actualizado: new Date() }, $inc: { version: 1 },
  }, { returnDocument: "after" }).select("+conversacion").lean();
  if (!c) {
    if (!await Consulta.exists({ codigo })) throw ausente();
    throw error(409, "Solo puedes cerrar una consulta respondida y actualizada.");
  }
  return detalle(c, true);
}

export async function eliminar(codigo, adminId, { password, version, soloImagenes }) {
  await validarAdmin(adminId, password);
  const filtro = { codigo, version, estado: "cerrado" };
  if (soloImagenes) {
    const c = await Consulta.findOneAndUpdate({ ...filtro, conFoto: true }, {
      $unset: { "conversacion.$[].imagen": 1 },
      $set: { conFoto: false, bytesFotos: 0, actualizado: new Date() },
      $inc: { version: 1 },
    }, { returnDocument: "after" }).select("+conversacion").lean();
    if (c) return detalle(c, true);
  } else {
    // La conversación, la clave anterior y las imágenes están embebidas
    // en un único documento. El borrado también retira el aviso del cliente.
    const resultado = await Consulta.deleteOne(filtro);
    if (resultado.deletedCount === 1) return { eliminado: true };
  }
  if (!await Consulta.exists({ codigo })) throw ausente();
  throw error(409, "Comprueba que la conversación esté cerrada y actualizada antes de eliminar datos.");
}
