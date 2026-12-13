import { createHmac, randomBytes, randomInt } from "node:crypto";
import { obtenerSecretoJwt } from "../config/jwt.js";
import { CodigoContacto } from "../models/CodigoContacto.js";
import { comprobarServicioCorreo, enviarCodigo } from "../utils/email.util.js";

const vigencia = 600;
const vigenciaPermiso = 300;
const espera = 60;
const error = (status, message) => Object.assign(new Error(message), { status });
const firma = (...partes) => createHmac("sha256", obtenerSecretoJwt())
  .update("electronova/correo/v2/").update(JSON.stringify(partes)).digest("hex");
const clave = (tipo, correo) => firma("destinatario", tipo, correo);
const codigoInvalido = () => error(400, "El código no es válido o venció. Usa el último recibido o solicita otro.");
export const permisoInvalido = () => error(410, "El permiso venció o ya se usó. Solicita un código nuevo.");

export function vinculoCuenta(cuenta) {
  return cuenta && [String(cuenta._id), cuenta.contraseña, cuenta.desbloqueos?.length || 0];
}

export async function solicitarReto({ tipo, correo, nombre, vinculo }) {
  await comprobarServicioCorreo();
  const ahora = Date.now();
  const _id = clave(tipo, correo);
  const solicitud = randomBytes(16).toString("hex");
  const pin = String(randomInt(0, 10 ** 10)).padStart(10, "0");
  const registro = {
    tipo, solicitud, creado: new Date(ahora), vence: new Date(ahora + vigencia * 1000),
    intentos: 5, usado: false,
    firma: vinculo ? firma("codigo", _id, solicitud, vinculo, pin) : randomBytes(32).toString("hex"),
  };
  // Una única reserva por tipo y correo. Al reenviar se reemplaza cualquier
  // código o permiso anterior. Dos solicitudes simultáneas no envían dos correos.
  try {
    await CodigoContacto.updateOne({ _id, creado: { $lte: new Date(ahora - espera * 1000) } },
      { $set: registro, $unset: { permiso: 1 } }, { upsert: true });
  } catch (e) {
    if (e.code === 11000) throw error(429, "Espera un minuto desde la última solicitud antes de pedir otro código.");
    throw e;
  }
  if (vinculo) {
    const enviar = async () => {
      try {
        await enviarCodigo({ correo, tipo, nombre, pin });
      } catch (err) {
        // Si el transporte falló, invalida solo esta solicitud, nunca una posterior.
        await CodigoContacto.updateOne({ _id, solicitud }, { $set: { usado: true }, $unset: { firma: 1, permiso: 1 } });
        throw err;
      }
    };
    if (tipo === "registro") await enviar();
    else {
      // En recuperación y contacto se devuelve un acuse idéntico, sin esperar
      // el SMTP de una cuenta real ni revelar si la dirección está registrada.
      void enviar().catch(() => console.error("[Correo] No fue posible completar la solicitud de " + tipo + "."));
    }
  }
  return { solicitud, espera, venceEn: vigencia };
}

export async function consumirReto({ tipo, correo, solicitud, pin, vinculo }) {
  if (!/^[a-f0-9]{32}$/.test(solicitud) || typeof pin !== "string" || !/^[0-9]{10}$/.test(pin)) throw codigoInvalido();
  const _id = clave(tipo, correo);
  const acierto = { $eq: ["$firma", firma("codigo", _id, solicitud, vinculo, pin)] };
  const permiso = tipo === "recuperacion" ? randomBytes(32).toString("hex") : null;
  const cambios = {
    usado: acierto,
    intentos: { $cond: [acierto, "$intentos", { $subtract: ["$intentos", 1] }] },
    firma: { $cond: [acierto, "$$REMOVE", "$firma"] },
  };
  if (permiso) {
    cambios.permiso = { $cond: [acierto, firma("permiso", _id, vinculo, permiso), "$$REMOVE"] };
    cambios.vence = { $cond: [acierto, new Date(Date.now() + vigenciaPermiso * 1000), "$vence"] };
  }
  // La comparación, el descuento de intentos y el consumo son una sola escritura.
  const resultado = await CodigoContacto.findOneAndUpdate({
    _id, tipo, solicitud, vence: { $gt: new Date() }, usado: false, intentos: { $gt: 0 },
  }, [{ $set: cambios }], { updatePipeline: true, returnDocument: "after" }).select("usado").lean();
  if (!resultado?.usado || !vinculo) throw codigoInvalido();
  if (permiso) return { permiso, venceEn: vigenciaPermiso };
}

export async function consumirPermiso(correo, vinculo, permiso) {
  const tipo = "recuperacion";
  const _id = clave(tipo, correo);
  const resultado = await CodigoContacto.updateOne({
    _id, tipo, usado: true, vence: { $gt: new Date() },
    permiso: firma("permiso", _id, vinculo, permiso),
  }, { $unset: { permiso: 1 } });
  if (!vinculo || resultado.modifiedCount !== 1) throw permisoInvalido();
}
