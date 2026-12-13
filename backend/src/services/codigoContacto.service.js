import { Usuario } from "../models/Usuario.js";
import { estadoCuenta } from "./cuenta.service.js";
import { solicitarReto, consumirReto, vinculoCuenta } from "./codigosCorreo.service.js";

const buscar = correo => Usuario.findOne({ correo }).select("_id nombres nombre correo contraseña +desbloqueos").lean();

export async function solicitarCodigo(correo) {
  const usuario = await buscar(correo);
  const cuenta = usuario && await estadoCuenta(usuario._id);
  return solicitarReto({
    tipo: "contacto", correo, nombre: usuario?.nombres || usuario?.nombre,
    vinculo: cuenta && !cuenta.bloqueada ? vinculoCuenta(usuario) : null,
  });
}

// Verificar el contacto no inicia sesión ni da acceso al historial.
export async function validarCodigo({ correo, solicitud, pin }) {
  const usuario = await buscar(correo);
  await consumirReto({ tipo: "contacto", correo, solicitud, pin, vinculo: vinculoCuenta(usuario) });
  const cuenta = await estadoCuenta(usuario._id);
  if (!cuenta || cuenta.bloqueada) {
    throw Object.assign(new Error("No se pudo verificar la consulta. Inicia sesión para revisar tu cuenta."), { status: 400 });
  }
  return usuario._id;
}
