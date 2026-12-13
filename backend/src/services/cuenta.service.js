import { Pedido } from "../models/Pedido.js";
import { Usuario } from "../models/Usuario.js";
import { emitirSoporte } from "./soporte.service.js";

const MAX_FALTAS = 3;
export const camposCuenta = "+bloqueoManual +faltasLeidas +desbloqueos +limiteFaltas +retiroPendiente";
const proyeccion = "_id " + camposCuenta;
const clienteInexistente = () => Object.assign(new Error("No se encontró la cuenta del cliente."), { status: 404 });
const conflicto = () => Object.assign(new Error("La cuenta cambió. Actualiza los datos antes de continuar."), { status: 409 });

// En MongoDB local sin réplica, las decisiones sobre pedidos distintos del mismo
// cliente deben leer el saldo por turnos. La reserva caduca si se apaga el proceso.
export async function gestionarSaldo(id, operacion) {
  if (!/^[a-f0-9]{24}$/i.test(String(id))) throw clienteInexistente();
  const gestionHasta = new Date(Date.now() + 60000);
  const usuario = await Usuario.findOneAndUpdate({
    _id: id, $or: [{ gestionHasta: { $exists: false } }, { gestionHasta: { $lt: new Date() } }],
  }, { $set: { gestionHasta } }, { returnDocument: "after", timestamps: false }).select(proyeccion);
  if (!usuario) {
    if (!await Usuario.exists({ _id: id })) throw clienteInexistente();
    throw conflicto();
  }
  const reserva = { _id: id, gestionHasta };
  try {
    return await operacion(await calcularEstado(usuario), reserva, usuario.bloqueoManual);
  } finally {
    await Usuario.updateOne(reserva, { $unset: { gestionHasta: 1 } }, { timestamps: false });
  }
}

// La decisión se guarda primero en Usuario. Si se interrumpe la segunda escritura,
// la siguiente consulta la completa sin conceder dos veces la misma oportunidad.
async function completarRetiro(id, codigo) {
  await Pedido.collection.updateOne({
    "cliente.id": String(id), codigo, metodo: "yape", estado: "anulado", "pago.falta": true,
  }, [
    { $unset: ["pago.falta", "pago.numeroFalta"] },
    { $replaceWith: { $cond: [
      "$eliminado",
      { _id: "$_id", codigo: { $concat: ["eliminado/", "$_id"] }, eliminado: true },
      "$$ROOT",
    ] } },
  ]);
  await Usuario.updateOne({ _id: id, retiroPendiente: codigo }, {
    $unset: { retiroPendiente: 1 }, $pull: { faltasLeidas: codigo },
  });
}

// El pedido anulado es el registro de la falta. No hay un contador independiente
// que se pueda duplicar al reintentar una anulación o al reiniciar MongoDB.
async function calcularEstado(usuario) {
  if (usuario.retiroPendiente) await completarRetiro(usuario._id, usuario.retiroPendiente);
  const filas = await Pedido.find({
    "cliente.id": String(usuario._id),
    metodo: "yape", estado: "anulado", "pago.falta": true,
  }).select("codigo eliminado pago.motivo pago.fechaAnulacion -_id").sort({ "pago.fechaAnulacion": -1 }).lean();
  const leidas = new Set(usuario.faltasLeidas);
  const historial = filas.map(({ codigo, pago, eliminado }) => ({
    codigo, fecha: pago.fechaAnulacion, sinLeer: !eliminado && !leidas.has(codigo),
    ...(eliminado ? { eliminado: true, motivo: "El pedido asociado a esta falta se eliminó." } : { motivo: pago.motivo }),
  }));
  const faltas = historial.length;
  const ultimo = usuario.desbloqueos?.at(-1);
  const limite = usuario.limiteFaltas ?? (ultimo ? ultimo.faltasAcumuladas + ultimo.oportunidades : MAX_FALTAS);
  const restantes = Math.min(MAX_FALTAS, Math.max(0, limite - faltas));
  const manual = Boolean(usuario.bloqueoManual?.fecha);
  const bloqueada = manual || !restantes;
  const motivo = manual ? usuario.bloqueoManual.motivo :
    bloqueada ? "Se agotaron tus oportunidades por faltas de pago." : "";
  return {
    huboDesbloqueo: Boolean(ultimo), numeroDesbloqueos: usuario.desbloqueos?.length ?? 0,
    porcentaje: Math.round(100 * restantes / MAX_FALTAS), faltas, restantes,
    bloqueada, manual, motivo, sinLeer: historial.filter(f => f.sinLeer).length, historial,
  };
}

export async function estadoCuenta(id) {
  if (!/^[a-f0-9]{24}$/i.test(String(id))) return null;
  const usuario = await Usuario.findById(id).select(proyeccion);
  return usuario ? calcularEstado(usuario) : null;
}

async function aplicar(reserva, cambios) {
  const actualizada = await Usuario.findOneAndUpdate(reserva, cambios,
    { returnDocument: "after", runValidators: true }).select(proyeccion);
  if (!actualizada) throw conflicto();
  return calcularEstado(actualizada);
}

export function bloquearCuenta(id, adminId, motivo) {
  return gestionarSaldo(id, (cuenta, reserva) => cuenta.manual ? cuenta : aplicar(reserva, {
    $set: { bloqueoManual: { fecha: new Date(), administrador: adminId, motivo } },
  }));
}

export async function desbloquearCuenta(id, adminId, oportunidades, cicloEsperado) {
  if (![1, 2, 3].includes(oportunidades)) {
    throw Object.assign(new Error("Elige una, dos o tres oportunidades."), { status: 400 });
  }
  return gestionarSaldo(id, (cuenta, reserva, bloqueoManual) => {
    if (!cuenta.bloqueada || (cicloEsperado !== undefined && cicloEsperado !== cuenta.numeroDesbloqueos)) {
      throw conflicto();
    }
    return aplicar(reserva, {
      $push: { desbloqueos: {
        administrador: adminId, fecha: new Date(), oportunidades,
        faltasAcumuladas: cuenta.faltas, bloqueoManual,
      } },
      $unset: { bloqueoManual: 1, limiteFaltas: 1 },
      $addToSet: { faltasLeidas: { $each: cuenta.historial.map(f => f.codigo) } },
    });
  });
}

export function eliminarFalta(id, adminId, codigoFalta, cicloEsperado) {
  return gestionarSaldo(id, (cuenta, reserva) => {
    if (cuenta.bloqueada && cicloEsperado !== undefined && cicloEsperado !== cuenta.numeroDesbloqueos) {
      throw conflicto();
    }
    if (!cuenta.historial.some(f => f.codigo === codigoFalta)) {
      throw Object.assign(new Error("La falta ya no está disponible en esta cuenta."), { status: 409 });
    }
    const faltas = cuenta.faltas - 1;
    const oportunidades = Math.min(MAX_FALTAS, cuenta.restantes + 1);
    // El tope impide acumular crédito extra al retirar faltas antiguas con el saldo al 100 %.
    const cambios = { $set: { retiroPendiente: codigoFalta, limiteFaltas: faltas + oportunidades } };
    if (cuenta.bloqueada && !cuenta.manual) {
      // Cambiar el ciclo invalida las sesiones y permisos de soporte del bloqueo anterior.
      cambios.$push = { desbloqueos: {
        administrador: adminId, fecha: new Date(), oportunidades, faltasAcumuladas: faltas,
      } };
    }
    return aplicar(reserva, cambios);
  });
}

// Llamar tras verificar las credenciales o el token. No exponer el historial
// en los errores de acceso y no confiar en un estado guardado en el JWT.
export async function comprobarAccesoCliente(usuario) {
  const estado = await calcularEstado(usuario);
  if (estado.bloqueada) {
    const { bloqueada, porcentaje, faltas, restantes, manual, motivo } = estado;
    throw Object.assign(new Error("Esta cuenta fue bloqueada."), {
      status: 403, code: "CUENTA_BLOQUEADA", clienteBloqueado: String(usuario._id),
      cicloBloqueado: estado.numeroDesbloqueos,
      cuenta: {
        bloqueada, porcentaje, faltas, restantes, manual, motivo, huboDesbloqueo: estado.huboDesbloqueo,
        ...(!manual && estado.historial.length && !estado.historial[0].eliminado ? {
          ultimoPedido: estado.historial[0].codigo.slice(-8).toUpperCase(),
          motivoAnulacion: estado.historial[0].motivo,
        } : {}),
      },
    });
  }
  return estado;
}

export function responderBloqueo(error, res) {
  if (typeof res.cookie === "function") emitirSoporte(res, error.clienteBloqueado, error.cicloBloqueado);
  return res.status(403).json({ code: error.code, message: error.message, cuenta: error.cuenta });
}
