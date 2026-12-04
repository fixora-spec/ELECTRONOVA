import * as z from "zod";
import { pedidosService } from "../services/pedidos.service.js";

const identificador = /^[a-f\d]{24}$/i;
const clave = /^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i;
const solicitudPedido = z.object({
  claveSolicitud: z.string().regex(clave),
  items: z.array(z.object({
    idProducto: z.string().regex(identificador).toLowerCase(),
    cantidad: z.number().int().min(1).max(99),
    precioVisto: z.number().min(0).optional(),
  })).min(1).max(50),
});

const aceptacionPedido = z.object({
  claveSolicitud: z.string().regex(clave),
  aceptado: z.literal(true),
});

const crearPedido = async (req, res, next) => {
  const solicitud = solicitudPedido.safeParse(req.body);
  if (!solicitud.success) {
    return res.status(400).json({ message: "Revisa el carrito. Admite de 1 a 50 productos y de 1 a 99 unidades por producto." });
  }
  const ids = solicitud.data.items.map((item) => item.idProducto);
  if (new Set(ids).size !== ids.length) {
    return res.status(400).json({ message: "Reúne las unidades de cada producto en una sola línea." });
  }
  try {
    const pedido = await pedidosService.crear(solicitud.data);
    return res.set("Cache-Control", "no-store").status(201).json(pedido);
  } catch (error) {
    if (error.code === "PRECIO_ACTUALIZADO") {
      return res.status(409).json({ code: error.code, message: error.message, precios: error.precios });
    }
    if (!error.status) return res.status(500).json({ message: "No se pudo preparar la boleta. Vuelve a intentarlo con el mismo carrito." });
    next(error);
  }
};

const listarPedidosRecientes = async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    return res.json(await pedidosService.recientes());
  } catch {
    return res.status(500).json({ message: "No se pudo consultar la lista de pedidos recientes." });
  }
};

const obtenerPedido = async (req, res, next) => {
  try {
    const pedido = await pedidosService.obtener(req.params.codigo);
    return res.set("Cache-Control", "no-store").json(pedido);
  } catch (error) {
    if (!error.status) return res.status(500).json({ message: "No se pudo consultar el pedido." });
    next(error);
  }
};

const obtenerPdfPedido = async (req, res, next) => {
  try {
    const pdf = await pedidosService.obtenerPdf(req.params.codigo);
    const disposicion = req.query.descargar === "1" ? "attachment" : "inline";
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposicion}; filename="Boleta-ELECTRONOVA-${req.params.codigo}.pdf"`,
      "Cache-Control": "private, no-store",
    }).send(pdf);
  } catch (error) {
    if (!error.status) return res.status(500).json({ message: "No se pudo obtener el PDF del pedido." });
    next(error);
  }
};

const aceptarPedido = async (req, res, next) => {
  const solicitud = aceptacionPedido.safeParse(req.body);
  if (!solicitud.success) {
    return res.status(400).json({ message: "Revisa la boleta y confirma la aceptación desde tu carrito." });
  }
  try {
    const pedido = await pedidosService.aceptar(req.params.codigo, solicitud.data.claveSolicitud);
    return res.set("Cache-Control", "no-store").json(pedido);
  } catch (error) {
    if (error.status && error.code) return res.set("Cache-Control", "no-store").status(error.status).json({ code: error.code, message: error.message });
    if (!error.status) return res.status(500).json({ message: "No se pudo confirmar el envío del PDF. Consulta el estado de la boleta." });
    next(error);
  }
};

export { crearPedido, obtenerPedido, obtenerPdfPedido, aceptarPedido, listarPedidosRecientes };
