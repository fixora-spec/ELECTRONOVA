import { z } from "zod";
import { usuariosService } from "../services/usuarios.service.js";
import { responderBloqueo } from "../services/cuenta.service.js";

const nombres = z.string().trim().normalize().min(2).max(50)
  .regex(/^\p{L}[\p{L}\p{M} .'’\-]*$/u)
  .transform(nombre => nombre.replace(/ +/g, " "));
const datosPerfil = z.strictObject({
  nombres: nombres.optional(), foto: z.string().min(1).nullable().optional(),
}).refine(datos => datos.nombres !== undefined || datos.foto !== undefined);
const lectura = z.strictObject({ codigos: z.array(z.string().regex(/^[a-f0-9]{32}$/i)).min(1).max(3) });

export const getUsuarios = async (_req, res) => res.json(await usuariosService.listarTodos());
export const getPerfil = async (req, res) => res.json(await usuariosService.perfil(req.user));

export async function guardarPerfil(req, res) {
  const datos = datosPerfil.safeParse(req.body);
  if (!datos.success) return res.status(400).json({
    message: "Solo puedes modificar la foto y los nombres. Usa de 2 a 50 caracteres para el nombre.",
  });
  res.json(await usuariosService.guardarPerfil(req.user, datos.data));
}

export async function leerFaltas(req, res) {
  const datos = lectura.safeParse(req.body);
  if (!datos.success) return res.status(400).json({ message: "Revisa los avisos seleccionados." });
  res.json(await usuariosService.leerFaltas(req.user, datos.data.codigos));
}

export function errorDePerfil(error, _req, res, next) {
  if (error.code === "CUENTA_BLOQUEADA" && !res.headersSent) return responderBloqueo(error, res);
  next(error);
}
