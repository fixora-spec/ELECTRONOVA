import { normalizarFoto } from "../services/foto.service.js";
import { z } from "zod";
import { pedidosService as pedidos } from "../services/pedidos.service.js";
import { configurarYape, consultaYape } from "../services/yape.service.js";
import { Administrador } from "../models/Administrador.js";

const texto = max => z.string().trim().max(max).refine(s => !/[\x00-\x1f\x7f]/.test(s));
const referencia = z.string().trim().regex(/^[a-zA-Z0-9-]{5,40}$/).toUpperCase();
const password = z.string().min(5).max(30);
const telefono = z.string().trim().regex(/^9\d{8}$/);
const nombre = texto(80).refine(s => s.length >= 2 && /\p{L}/u.test(s));
const contacto = z.strictObject({ nombre, telefono });
const localidad = texto(80).refine(s => s.length >= 2 && /\p{L}/u.test(s));
const entrega = z.discriminatedUnion("tipo", [
  z.strictObject({
    tipo: z.literal("recojo"), telefono,
    direccion: z.literal("").default(""), referencia: z.literal("").default(""),
  }),
  z.strictObject({
    tipo: z.literal("envio"), telefono, nombreContacto: nombre,
    contactos: z.array(contacto).max(2).default([]),
    direccion: texto(180).refine(s => s.length >= 5),
    distrito: localidad, provincia: z.union([z.literal(""), localidad]).default(""),
    referencia: texto(180).default(""), fotoReferencia: z.string().default(""),
  }),
]).refine(e => e.tipo === "recojo" ||
  new Set([e.telefono, ...e.contactos.map(c => c.telefono)]).size === 1 + e.contactos.length);
const reporte = z.strictObject({
  operacion: z.union([referencia, z.literal("")]).default(""), captura: z.string().default(""),
}).refine(datos => Boolean(datos.operacion || datos.captura));
const crear = z.strictObject({
  claveSolicitud: z.string().regex(/^[a-f0-9]{32}$/i).toLowerCase(),
  items: z.array(z.strictObject({
    idProducto: z.string().regex(/^[a-f0-9]{24}$/i).toLowerCase(),
    cantidad: z.number().int().min(1).max(99), precioVisto: z.number().finite().positive(),
  })).min(1).max(50).refine(items => new Set(items.map(i => i.idProducto)).size === items.length),
  metodo: z.literal("yape"), entrega,
});
const filtros = z.strictObject({
  page: z.coerce.number().int().positive().max(100000).default(1),
  q: texto(150).optional(),
  estado: z.enum(["", "anterior", "pendiente", "revision", "anulado", "pagado"]).optional(),
});
const confirmar = z.strictObject({ referencia, importeCentimos: z.number().int().positive().safe(), password });
const bloqueo = z.strictObject({ motivo: texto(180).refine(s => s.length >= 5), password });
const desbloqueo = z.strictObject({ oportunidades: z.number().int().min(1).max(3), password });
const retiro = z.strictObject({ codigoFalta: z.string().regex(/^[a-f\d]{32}$/i).toLowerCase(), password });
const eliminar = z.strictObject({ password, estado: z.enum(["pagado", "anulado"]), soloImagenes: z.boolean() });
const anular = bloqueo.extend({ falta: z.boolean().default(false) });
const lectura = z.strictObject({ estado: z.enum(["pendiente", "revision", "pagado", "anulado"]) });
const cambiarQr = z.strictObject({ titular: texto(90).refine(s => s.length >= 3), password });

async function validarAdmin(req, clave) {
  const admin = await Administrador.findById(req.user.id);
  if (!admin || !(await admin.comparePassword(clave))) {
    throw Object.assign(new Error("Comprueba tu contraseña de administrador."), { status: 403 });
  }
}

export const pedidosController = {
  config: async (_req, res) => res.json({ yape: await consultaYape() }),
  guardarYape: async (req, res) => {
    const datos = cambiarQr.parse(req.body);
    await validarAdmin(req, datos.password);
    if (!req.file) return res.status(400).json({ message: "Selecciona la imagen del QR." });
    res.json({ yape: await configurarYape(req.file.buffer, datos.titular, req.user.id) });
  },
  crear: async (req, res) => {
    const datos = crear.parse(req.body);
    if (datos.entrega.fotoReferencia) {
      datos.entrega.fotoReferencia = await normalizarFoto(datos.entrega.fotoReferencia, "referencia");
    }
    res.status(201).json(await pedidos.crear(datos, req.user));
  },
  lista: async (req, res) => res.json(await pedidos.listar(req.user, filtros.parse(req.query))),
  avisos: async (req, res) => res.json(await pedidos.avisos(req.user)),
  leer: async (req, res) => {
    const { estado } = lectura.parse(req.body);
    res.json(await pedidos.leer(req.params.codigo, req.user, estado));
  },
  recientes: async (_req, res) => res.json(await pedidos.recientes()),
  obtener: async (req, res) => res.json(await pedidos.obtener(req.params.codigo, req.user)),
  reportar: async (req, res) => {
    const { operacion, captura } = reporte.parse(req.body);
    const foto = captura ? await normalizarFoto(captura, "captura") : "";
    res.json(await pedidos.reportar(req.params.codigo, req.user, operacion, foto));
  },
  confirmar: async (req, res) => {
    const datos = confirmar.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.confirmar(req.params.codigo, req.user, datos));
  },
  anular: async (req, res) => {
    const datos = anular.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.anular(req.params.codigo, req.user, datos.motivo, datos.falta));
  },
  bloquear: async (req, res) => {
    const datos = bloqueo.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.bloquear(req.params.codigo, req.user, datos.motivo));
  },
  desbloquear: async (req, res) => {
    const datos = desbloqueo.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.desbloquear(req.params.codigo, req.user, datos.oportunidades));
  },
  eliminarFalta: async (req, res) => {
    const datos = retiro.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.eliminarFalta(req.params.codigo, req.user, datos.codigoFalta));
  },
  disponible: async (req, res) => res.json(await pedidos.disponible(req.params.codigo, req.user)),
  eliminar: async (req, res) => {
    const datos = eliminar.parse(req.body);
    await validarAdmin(req, datos.password);
    res.json(await pedidos.eliminar(req.params.codigo, req.user, datos));
  },
  pdf: async (req, res) => {
    const pdf = await pedidos.obtenerPdf(req.params.codigo, req.user);
    const disposicion = req.query.descargar === "1" ? "attachment" : "inline";
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": disposicion + '; filename="Boleta-ELECTRONOVA-' + req.params.codigo + '.pdf"',
    }).send(pdf);
  },
};

export function errorDePedido(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Revisa los campos del pedido y vuelve a intentarlo." });
  if (error.name === "MulterError") return res.status(400).json({ message: "Elige un solo QR de hasta 2 MB." });
  if (error.code === "PRECIO_ACTUALIZADO") {
    return res.status(409).json({ code: error.code, message: error.message, precios: error.precios });
  }
  if (error.status && error.status !== 500) return res.status(error.status).json({ message: error.message });
  console.error("[Pedidos] Operación no completada", error.name);
  res.status(500).json({ message: "No se pudo completar la operación. Revisa el pedido antes de reintentar." });
}
