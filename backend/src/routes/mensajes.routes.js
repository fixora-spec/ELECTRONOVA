import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authMiddleware, adminMiddleware } from "../middlewares/auth.middleware.js";
import { identidadSoporte } from "../services/soporte.service.js";
import { solicitarCodigo } from "../services/codigoContacto.service.js";
import * as mensajes from "../services/mensajes.service.js";

const router = Router();
const limite = (limit, windowMs = 60000, skipSuccessfulRequests = false) => rateLimit({
  limit, windowMs, skipSuccessfulRequests, standardHeaders: true, legacyHeaders: false,
  message: { message: "Hay demasiados intentos. Espera un momento antes de volver a enviar." },
});
const envioCliente = limite(18);
const gestion = limite(25);
const nueva = limite(20, 15 * 60000);
const revalidar = limite(8, 15 * 60000, true);
const cliente = (req, res, next) => req.user.rol === "CLIENTE" ? next()
  : res.status(403).json({ message: "Se requiere una cuenta de cliente." });
const texto = (min, max) => z.string().trim().min(min).max(max).regex(/^[^\p{Cc}]+$/u);
const mensaje = z.string().trim().min(1).max(1200).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+$/);
const imagen = z.string().max(6990600).optional();
const contacto = z.strictObject({
  nombre: texto(2, 90), correo: z.string().trim().max(150).email().toLowerCase(),
  telefono: z.string().regex(/^(?:9\d{8})?$/).optional(), motivo: texto(2, 80),
  mensaje: mensaje.min(10), imagen,
});
const porCorreo = contacto.extend({
  solicitud: z.string().regex(/^[a-f\d]{32}$/), pin: z.string().regex(/^\d{10}$/),
});
const clave = z.string().trim().regex(/^[a-f\d]{48}$/i).toLowerCase();
const version = z.number().int().positive().safe();
const respuesta = z.strictObject({ version, mensaje, imagen });
const apelacion = z.strictObject({ version: z.number().int().min(0).safe(), mensaje: mensaje.min(10), imagen });
const decision = z.strictObject({ password: z.string().min(5).max(30), oportunidades: z.number().int().min(1).max(3) });
const consulta = z.strictObject({ desde: z.string().regex(/^[a-f0-9]{32}\.\d{1,4}$/).optional() });
const pagina = z.strictObject({ page: z.coerce.number().int().min(1).max(1000000).default(1) });
const filtros = pagina.extend({
  q: z.string().trim().max(150).optional(), tipo: z.enum(["", "contacto", "bloqueo"]).optional(),
  estado: z.enum(["", "pendiente", "respondido", "cerrado"]).optional(),
});
const propia = req => ({ codigo: req.params.codigo, clienteId: req.user.id });

function ejecutar(esquema, operacion, status = 200) {
  return async (req, res) => {
    const entrada = esquema?.safeParse(req.method === "POST" ? req.body : req.query);
    if (entrada && !entrada.success) {
      return res.status(400).json({ message: "Revisa los datos enviados y el formato de los campos." });
    }
    const resultado = await operacion(req, entrada?.data);
    res.status(status).json(resultado);
  };
}

router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (req.method === "POST" && (!req.is("application/json") || req.get("X-Electronova") !== "mensaje")) {
    return res.status(403).json({ message: "Solicitud de contacto no admitida." });
  }
  next();
});
router.param("codigo", (req, res, next, valor) => {
  if (!/^[a-f\d]{32}$/i.test(valor)) return res.status(404).json({ message: "No se encontró la consulta." });
  req.params.codigo = valor.toLowerCase();
  next();
});

// El código privado nunca forma parte de la URL, la lista o los enlaces del panel.
router.post("/invitado/codigo", limite(10, 15 * 60000), ejecutar(contacto.pick({ correo: true }),
  (_, { correo }) => solicitarCodigo(correo), 202));
router.post("/invitado", nueva, ejecutar(porCorreo, (_, datos) => mensajes.contactoVerificado(datos), 201));
router.post("/invitado/consultar", limite(35), ejecutar(consulta.extend({ clave }),
  (_, datos) => mensajes.ver(mensajes.porClave(datos.clave), false, datos.desde)));
router.post("/invitado/responder", (_req, res) =>
  res.status(410).json({ message: "Inicia sesión y vincula la conversación para responder." }));

router.get("/soporte", ejecutar(consulta, (req, datos) => mensajes.soporte(identidadSoporte(req), null, datos.desde)));
router.post("/soporte", limite(12), ejecutar(apelacion, (req, datos) => mensajes.soporte(identidadSoporte(req), datos)));

router.use(authMiddleware);
router.get("/avisos", cliente, ejecutar(null, req => mensajes.avisos(req.user.id)));
router.post("/mios", cliente, envioCliente, ejecutar(contacto, (req, datos) => mensajes.crearContacto(datos, req.user), 201));
router.get("/mios", cliente, ejecutar(pagina, (req, datos) => mensajes.listar(datos, req.user.id)));
router.post("/mios/vincular", cliente, limite(10), ejecutar(z.strictObject({ clave }),
  (req, datos) => mensajes.vincular(datos.clave, req.user)));
router.get("/mios/:codigo", cliente, ejecutar(consulta, (req, datos) => mensajes.ver(propia(req), false, datos.desde)));
router.post("/mios/:codigo/leer", cliente, ejecutar(z.strictObject({ version }),
  (req, datos) => mensajes.leer(propia(req), datos.version)));
router.post("/mios/:codigo/responder", cliente, envioCliente, ejecutar(respuesta,
  (req, datos) => mensajes.responder(propia(req), datos)));

router.use("/admin", adminMiddleware);
router.get("/admin/avisos", ejecutar(null, () => mensajes.avisos()));
router.get("/admin", ejecutar(filtros, (_, datos) => mensajes.listar(datos)));
router.get("/admin/:codigo", ejecutar(null, req => mensajes.ver({ codigo: req.params.codigo }, true)));
router.post("/admin/:codigo/responder", gestion, ejecutar(respuesta,
  (req, datos) => mensajes.responder({ codigo: req.params.codigo }, datos, req.admin.id)));
router.post("/admin/:codigo/cerrar", gestion, ejecutar(z.strictObject({ version }),
  (req, datos) => mensajes.cerrar(req.params.codigo, datos.version)));
router.post("/admin/:codigo/eliminar", revalidar, ejecutar(z.strictObject({
  version, password: decision.shape.password, soloImagenes: z.boolean(),
}), (req, datos) => mensajes.eliminar(req.params.codigo, req.admin.id, datos)));
router.post("/admin/:codigo/desbloquear", revalidar, ejecutar(decision,
  (req, datos) => mensajes.reactivar(req.params.codigo, req.admin.id, datos)));
router.post("/admin/:codigo/eliminar-falta", revalidar, ejecutar(z.strictObject({
  codigoFalta: z.string().regex(/^[a-f\d]{32}$/i).toLowerCase(), password: decision.shape.password,
}), (req, datos) => mensajes.retirarFalta(req.params.codigo, req.admin.id, datos)));

export { router as mensajesRoutes };
