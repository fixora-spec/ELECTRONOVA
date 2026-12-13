import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { isDeepStrictEqual } from "node:util";
import { conFotos } from "./avatares.service.js";
import { estadoCuenta, bloquearCuenta, desbloquearCuenta, eliminarFalta, gestionarSaldo } from "./cuenta.service.js";
import { generarBoletaPdf } from "./boletaPdf.service.js";
import { Pedido } from "../models/Pedido.js";
import { Producto } from "../models/Producto.js";
import { urlReciboPedido } from "./whatsapp.service.js";
import { consultaYape } from "./yape.service.js";

const errorPedido = (status, message, code) => Object.assign(new Error(message), { status, code });

const centimos = (precio) => {
  // Mueve el punto decimal antes de redondear, también para importes como 10.075.
  const [mantisa, exponente = "0"] = String(precio).split("e");
  const valor = Math.round(Number(mantisa + "e" + (Number(exponente) + 2)));
  if (!Number.isFinite(precio) || precio <= 0 || valor < 1 || !Number.isSafeInteger(valor)) {
    throw errorPedido(409, "Un producto tiene un precio inválido. Actualiza el carrito.");
  }
  return valor;
};

const imagenDelPedido = async (ubicacion) => {
  if (!ubicacion) return "";
  if (/^\/catalogo\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(ubicacion)) return ubicacion;
  if (/^https?:\/\//i.test(ubicacion)) return ubicacion;
  // Conserva una miniatura de la foto local sin duplicar un archivo grande por pedido.
  const prefijo = "data:image/jpeg;base64,";
  if (!ubicacion.startsWith(prefijo)) return "";
  try {
    const bytes = Buffer.from(ubicacion.slice(prefijo.length), "base64");
    const miniatura = await sharp(bytes).resize(150, 150, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 70 }).toBuffer();
    return prefijo + miniatura.toString("base64");
  } catch {
    return "";
  }
};

const capturarCatalogo = async (solicitud) => {
  const productos = await Producto.find({
    _id: { $in: solicitud.map((item) => item.idProducto) },
    estado: { $ne: false },
  }).populate("idCategoria", "nombre")
    .populate({ path: "imagenes", select: "ubicacion idProducto", perDocumentLimit: 1, options: { sort: { _id: 1 } } })
    .lean();
  const porId = new Map(productos.map((producto) => [String(producto._id), producto]));
  const precios = solicitud.map(({ idProducto }) => {
    const producto = porId.get(idProducto);
    if (!producto) throw errorPedido(409, "Un producto fue retirado o está agotado. Revisa el carrito.");
    return centimos(producto.precio);
  });
  const cambioPrecio = solicitud.some(({ precioVisto }, index) =>
    precioVisto !== undefined && centimos(precioVisto) !== precios[index]);
  if (cambioPrecio) {
    throw Object.assign(errorPedido(409, "Actualizamos los precios del carrito. Revisa el nuevo total y confirma el pedido."), {
      code: "PRECIO_ACTUALIZADO",
      precios: solicitud.map(({ idProducto }, index) => ({ idProducto, precio: precios[index] / 100 })),
    });
  }
  const items = [];
  let totalCentimos = 0;
  for (const [index, { idProducto, cantidad }] of solicitud.entries()) {
    const producto = porId.get(idProducto);
    const precioCentimos = precios[index];
    const subtotalCentimos = precioCentimos * cantidad;
    totalCentimos += subtotalCentimos;
    if (!Number.isSafeInteger(totalCentimos)) throw errorPedido(400, "El importe del pedido supera el máximo.");
    items.push({
      idProducto, cantidad, precioCentimos, subtotalCentimos,
      nombre: producto.nombre,
      categoria: producto.idCategoria?.nombre || "",
      descripcionCorta: producto.descripcionCorta || "",
      descripcionCompleta: producto.descripcionCompleta || "",
      caracteristicas: producto.caracteristicas || "",
      especificacionesTec: producto.especificacionesTec || "",
      imagenPrincipal: await imagenDelPedido(producto.imagenes?.[0]?.ubicacion),
    });
  }
  return { items, totalCentimos };
};

const hash = valor => createHash("sha256").update(valor).digest("hex");
const noExiste = () => errorPedido(404, "No se encontró el pedido.");
const conflicto = () => errorPedido(409, "El pedido cambió. Actualiza su estado antes de continuar.");
const esAdmin = usuario => usuario.rol === "ADMINISTRATOR";
const visible = { eliminado: { $ne: true } };
const delUsuario = usuario => esAdmin(usuario) ? visible : { ...visible, "cliente.id": usuario.id };
const acceso = (codigo, usuario) => ({ ...delUsuario(usuario), codigo });
const idCliente = pedido => pedido.cliente?.id;
// El valor debe permanecer estable aunque cambie el secreto de las sesiones.
const huellaReferencia = referencia => hash("yape/" + referencia.trim().toUpperCase());

// Un pedido genera un único aviso por destinatario. Un cambio de estado
// sustituye el aviso anterior y reinicia las lecturas en la misma escritura.
const estadosConAviso = usuario => esAdmin(usuario) ? ["pendiente", "revision"] : ["pagado", "anulado"];

async function avisos(usuario) {
  const filtro = {
    ...delUsuario(usuario),
    metodo: "yape", estado: { $in: estadosConAviso(usuario) }, lectores: { $ne: usuario.id },
  };
  if (esAdmin(usuario)) return { total: await Pedido.countDocuments(filtro) };
  const grupos = await Pedido.aggregate([{ $match: filtro }, { $group: { _id: "$estado", n: { $sum: 1 } } }]);
  const porEstado = Object.fromEntries(grupos.map(g => [g._id, g.n]));
  const pagados = porEstado.pagado || 0;
  const anulados = porEstado.anulado || 0;
  return { total: pagados + anulados, pagados, anulados, faltas: usuario.cuenta?.sinLeer || 0 };
}

async function leer(codigo, usuario, estado) {
  if (!estadosConAviso(usuario).includes(estado)) throw noExiste();
  // El estado recibido es el que se mostró. Una pestaña con datos antiguos
  // nunca puede marcar como leído un cambio que todavía no ha presentado.
  const resultado = await Pedido.updateOne(
    { ...acceso(codigo, usuario), metodo: "yape", estado },
    { $addToSet: { lectores: usuario.id } },
  );
  if (!resultado.matchedCount) throw noExiste();
  return { leido: true };
}

function ficha(p, usuario, fotos) {
  const esYape = p.metodo === "yape";
  // Los pedidos históricos de otros medios quedan en consulta, sin enlaces ni QR de pago.
  const archivado = p.estado === "pagado" && p.huellaPdf;
  const estado = esYape || archivado ? p.estado || "anterior" : "anterior";
  const { nombre, correo } = p.cliente ?? {};
  const { operacion, fecha, referencia, motivo, captura, falta, fechaAnulacion } = p.pago ?? {};
  const { qr, titular } = p.cobro ?? {};
  return {
    codigo: p.codigo, fecha: p.fecha, total: p.totalCentimos / 100,
    estado, metodo: esYape ? "yape" : "anterior",
    cliente: { nombre, correo, foto: fotos?.get(String(idCliente(p))) },
    ...(p.items && { tieneImagenes: Boolean(qr || captura || p.entrega?.fotoReferencia || p.items.some(i => i.imagenPrincipal)) }),
    sinLeer: Boolean(esYape && usuario && estadosConAviso(usuario).includes(estado) && !p.lectores?.includes(usuario.id)),
    entrega: p.entrega ?? {}, pago: esYape ? { operacion, fecha, referencia, motivo, captura, falta, fechaAnulacion } : { fecha, referencia },
    cobro: esYape ? { titular, qr: estado === "pendiente" ? qr : undefined } : { prueba: p.cobro?.prueba === true },
    items: p.items?.map(({ precioCentimos, subtotalCentimos, ...item }) => ({
      ...item, precio: precioCentimos / 100, subtotal: subtotalCentimos / 100,
    })),
  };
}

async function buscar(codigo, usuario) {
  const p = await Pedido.findOne(acceso(codigo, usuario)).lean();
  if (!p) throw noExiste();
  return p;
}

async function listar(usuario, { page = 1, q = "", estado = "" }) {
  const filtro = { ...delUsuario(usuario) };
  if (estado === "anterior") {
    filtro.$nor = [{ metodo: "yape", estado: { $exists: true } }, { estado: "pagado", huellaPdf: { $type: "string" } }];
  } else if (estado) {
    filtro.estado = estado;
    if (estado === "pagado") filtro.$and = [{ $or: [{ metodo: "yape" }, { huellaPdf: { $type: "string" } }] }];
    else filtro.metodo = "yape";
  }
  if (q) {
    const patron = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const coincide = new RegExp(patron, "i");
    filtro.$or = [{ codigo: coincide }, { "cliente.correo": coincide }, { "cliente.nombre": coincide }];
  }
  const tam = 12;
  const [lista, total] = await Promise.all([
    Pedido.find(filtro).select("-items -cobro.qr -entrega.fotoReferencia -pago.captura").sort({ fecha: -1, _id: -1 }).skip((page - 1) * tam).limit(tam).lean(),
    Pedido.countDocuments(filtro),
  ]);
  const fotos = esAdmin(usuario) ? await conFotos(lista, idCliente) : undefined;
  return { pedidos: lista.map(p => ficha(p, usuario, fotos)), total, totalPages: Math.max(1, Math.ceil(total / tam)), page };
}

async function recientes() {
  const pedidos = await Pedido.find({ ...visible, estado: "pagado", metodo: "yape" })
    .select("codigo fecha totalCentimos cliente.id cliente.nombre").sort({ fecha: -1, _id: -1 }).limit(12).lean();
  const fotos = await conFotos(pedidos, idCliente);
  return pedidos.map(({ codigo, fecha, totalCentimos, cliente }) => ({
    codigo, fecha, total: totalCentimos / 100,
    cliente: { nombre: cliente?.nombre, foto: fotos.get(String(cliente?.id)) },
  }));
}

function recuperar(p, solicitud) {
  if (p.eliminado) throw errorPedido(409, "Este pedido fue eliminado. Vuelve a preparar el carrito.");
  const { items, entrega, metodo } = solicitud;
  if (p.metodo !== metodo || p.items.length !== items.length ||
      items.some((it, i) => it.idProducto !== p.items[i].idProducto || it.cantidad !== p.items[i].cantidad ||
        centimos(it.precioVisto) !== p.items[i].precioCentimos) ||
      Object.keys(entrega).some(k => !isDeepStrictEqual(entrega[k], p.entrega[k]))) {
    throw errorPedido(409, "Este carrito ya generó un pedido. Revísalo en Mis pedidos.");
  }
  return ficha(p);
}

async function crear(solicitud, usuario) {
  const { claveSolicitud, items, entrega, metodo } = solicitud;
  if (metodo !== "yape") throw errorPedido(400, "El único medio de pago disponible es Yape.");
  const _id = hash(usuario.id + "/" + claveSolicitud);
  const previo = await Pedido.findById(_id).lean();
  if (previo) return recuperar(previo, solicitud);
  const datos = await capturarCatalogo(items);
  const codigo = randomBytes(16).toString("hex");
  const cliente = { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo };
  if (datos.totalCentimos > 50000) {
    throw errorPedido(400, "Yape admite hasta S/ 500 por operación. Ajusta el carrito o consulta con la tienda.");
  }
  const cobro = await consultaYape();
  if (!cobro) throw errorPedido(503, "El cobro con Yape aún no está habilitado.");
  const nuevo = { _id, codigo, ...datos, cliente, entrega, metodo, estado: "pendiente", cobro };
  if (Buffer.byteLength(JSON.stringify(nuevo)) > 12 * 1024 * 1024) {
    throw errorPedido(400, "El pedido resulta demasiado grande. Divide los productos en dos pedidos.");
  }
  // La clave por cliente permite recuperar el mismo pedido ante un doble clic.
  try {
    return ficha((await Pedido.create(nuevo)).toObject());
  } catch (err) {
    if (err.code !== 11000) throw err;
    const existente = await Pedido.findById(_id).lean();
    if (!existente) throw conflicto();
    return recuperar(existente, solicitud);
  }
}

async function reportar(codigo, usuario, operacion, captura) {
  const filtro = { ...visible, codigo, "cliente.id": usuario.id, metodo: "yape", estado: "pendiente" };
  const p = await Pedido.findOneAndUpdate(filtro,
    { $set: { estado: "revision", "pago.operacion": operacion, "pago.captura": captura, "pago.fechaReporte": new Date() }, $unset: { lectores: 1 } },
    { returnDocument: "after" }).lean();
  if (p) return ficha(p);
  const previo = await buscar(codigo, usuario);
  if (previo.estado === "revision" && (previo.pago?.operacion || "") === operacion &&
      (previo.pago?.captura || "") === captura) return ficha(previo);
  throw conflicto();
}

// El documento no existe antes del pago. Solo una copia gana la escritura, incluso
// si dos navegadores lo solicitan al mismo tiempo.
async function archivar(p) {
  if (p.estado !== "pagado" || !p.pago?.fecha || !p.pago?.referencia) {
    throw errorPedido(409, "La boleta se habilitará cuando el pago esté confirmado.");
  }
  if (p.boletaPdf) {
    const bytes = p.boletaPdf instanceof Uint8Array ? Buffer.from(p.boletaPdf) : Buffer.from(p.boletaPdf.value());
    if (p.huellaPdf !== hash(bytes)) throw errorPedido(500, "No se pudo verificar la boleta almacenada.");
    return bytes;
  }
  if (p.metodo !== "yape") throw errorPedido(409, "Este pedido anterior no tiene una boleta guardada.");
  const pdf = await generarBoletaPdf({ ...ficha(p), urlRecibo: urlReciboPedido(p.codigo) });
  const resultado = await Pedido.updateOne({ ...visible, _id: p._id, estado: "pagado", boletaPdf: null },
    { $set: { boletaPdf: pdf, huellaPdf: hash(pdf) } });
  if (resultado.modifiedCount === 1) return pdf;
  const guardado = await Pedido.findOne({ ...visible, _id: p._id }).select("+boletaPdf").lean();
  if (!guardado?.boletaPdf) throw conflicto();
  return archivar(guardado);
}

async function obtenerPdf(codigo, usuario) {
  const p = await Pedido.findOne(acceso(codigo, usuario)).select("+boletaPdf").lean();
  if (!p) throw noExiste();
  return archivar(p);
}

async function acreditar(p, referencia, autor) {
  if (p.estado === "pagado" && p.pago?.referencia === referencia) return;
  if (!["pendiente", "revision"].includes(p.estado)) throw conflicto();
  const filtro = { ...visible, _id: p._id, metodo: p.metodo, estado: p.estado };
  const cambios = { estado: "pagado", "pago.fecha": new Date(), "pago.referencia": referencia,
    "pago.huellaReferencia": huellaReferencia(referencia), "pago.verificadoPor": autor };
  let pagado;
  try {
    pagado = await Pedido.findOneAndUpdate(filtro,
      { $set: cambios, $unset: { "pago.motivo": 1, lectores: 1 } }, { returnDocument: "after" }).lean();
  } catch (err) {
    if (err.code === 11000) throw errorPedido(409, "La referencia ya está registrada en otro pago.");
    throw err;
  }
  if (!pagado) {
    const previo = await Pedido.findById(p._id).lean();
    if (previo?.estado === "pagado" && previo.pago?.referencia === referencia) return;
    throw conflicto();
  }
  // Si falla el render, el cobro queda registrado y la descarga reintenta el archivado.
  await archivar(pagado).catch(() => console.error("[Pedidos] El PDF se reintentará al descargarlo."));
}

async function confirmar(codigo, usuario, { importeCentimos, referencia }) {
  const p = await buscar(codigo, usuario);
  if (p.metodo !== "yape") throw errorPedido(409, "Solo se pueden confirmar abonos de Yape.");
  if (p.totalCentimos !== importeCentimos) throw errorPedido(409, "El abono no coincide con el importe del pedido.");
  if (p.pago?.operacion && p.pago.operacion !== referencia) throw errorPedido(409, "Verifica el número de operación reportado.");
  await acreditar(p, referencia, usuario.id);
  return detalle(await buscar(codigo, usuario), usuario);
}

async function detalle(p, usuario, estado) {
  if (!esAdmin(usuario)) return ficha(p, usuario);
  const fotos = await conFotos([p], idCliente);
  const pedido = ficha(p, usuario, fotos);
  if (p.metodo === "yape" && p.cliente?.id) {
    pedido.cuenta = estado || await estadoCuenta(p.cliente.id);
  }
  return pedido;
}

async function anular(codigo, usuario, motivo, falta) {
  // Una falta exige un reporte previo y una decisión explícita. Queda unida al
  // cambio atómico de estado del pedido y no depende de un contador aparte.
  const filtro = { ...visible, codigo, metodo: "yape", estado: falta ? "revision" : { $in: ["pendiente", "revision"] } };
  const cambios = { estado: "anulado", "pago.motivo": motivo, "pago.verificadoPor": usuario.id,
    "pago.falta": falta, "pago.fechaAnulacion": new Date() };
  const guardar = async () => {
    const p = await Pedido.findOneAndUpdate(filtro, { $set: cambios, $unset: { lectores: 1 } },
      { returnDocument: "after", runValidators: true }).lean();
    if (!p) throw conflicto();
    return p;
  };
  if (!falta) return detalle(await guardar(), usuario);
  const previo = await Pedido.findOne(filtro).select("cliente.id").lean();
  if (!previo) throw conflicto();
  const id = previo.cliente?.id;
  const pedido = await gestionarSaldo(id, async cuenta => {
    if (cuenta.bloqueada) {
      throw errorPedido(409, "Esta cuenta no admite más faltas. Puedes anular sin registrar otra falta.");
    }
    // Tras eliminar una falta intermedia, la cantidad ya no coincide con el mayor número.
    const ultima = await Pedido.findOne({ "cliente.id": id, "pago.numeroFalta": { $type: "number" } })
      .select("pago.numeroFalta").sort({ "pago.numeroFalta": -1 }).lean();
    cambios["pago.numeroFalta"] = Math.max(ultima?.pago.numeroFalta ?? 0, cuenta.faltas) + 1;
    try {
      return await guardar();
    } catch (error) {
      if (error.code === 11000) throw conflicto();
      throw error;
    }
  });
  return detalle(pedido, usuario);
}

async function gestionarCuenta(codigo, usuario, accion, dato) {
  // El destinatario proviene del pedido, nunca de un ID que envíe el formulario.
  const p = await buscar(codigo, usuario);
  if (!esAdmin(usuario) || p.metodo !== "yape" || !p.cliente?.id) throw noExiste();
  const cuenta = await accion(p.cliente.id, usuario.id, dato);
  return detalle(accion === eliminarFalta ? await buscar(codigo, usuario) : p, usuario, cuenta);
}

// Seguimiento de pantallas abiertas sin volver a enviar imágenes, direcciones o PDF.
async function disponible(codigo, usuario) {
  const [ficha] = await Pedido.aggregate([
    { $match: acceso(codigo, usuario) },
    { $project: { _id: 0, falta: { $cond: [
      { $eq: ["$estado", "anulado"] }, { $eq: ["$pago.falta", true] }, "$$REMOVE",
    ] }, tieneImagenes: { $or: [
      { $gt: ["$cobro.qr", ""] }, { $gt: ["$pago.captura", ""] }, { $gt: ["$entrega.fotoReferencia", ""] },
      { $anyElementTrue: [{ $map: {
        input: { $ifNull: ["$items.imagenPrincipal", []] }, as: "foto", in: { $gt: ["$$foto", ""] },
      } }] },
    ] } } },
  ]);
  if (!ficha) throw noExiste();
  return ficha;
}

// El _id conserva la huella de la solicitud para que reintentar el envío no
// recree el pedido. El índice único de código exige un valor incluso al borrar.
// Solo las faltas conservan la relación con el cliente y el código de su aviso.
function registroMinimo(p) {
  const registro = { _id: p._id, codigo: "eliminado/" + p._id, eliminado: true };
  if (p.metodo !== "yape") return registro;
  if (p.estado === "pagado") {
    if (!p.pago?.referencia) throw errorPedido(409, "Falta la referencia del pago. Revisa este pedido antes de eliminarlo.");
    registro.pago = { huellaReferencia: huellaReferencia(p.pago.referencia) };
  } else if (p.pago?.falta) {
    registro.codigo = p.codigo;
    registro.metodo = p.metodo;
    registro.estado = p.estado;
    registro.cliente = { id: p.cliente.id };
    registro.pago = {
      falta: true, numeroFalta: p.pago.numeroFalta, fechaAnulacion: p.pago.fechaAnulacion,
    };
  }
  return registro;
}

async function eliminar(codigo, usuario, { estado, soloImagenes }) {
  if (!esAdmin(usuario)) throw noExiste();
  const p = await Pedido.findOne({ ...visible, codigo })
    .select("codigo estado metodo cliente.id pago.referencia pago.falta pago.numeroFalta pago.fechaAnulacion huellaPdf").lean();
  if (!p) throw noExiste();
  if (!["pagado", "anulado"].includes(estado) || p.estado !== estado ||
      (p.metodo !== "yape" && !(estado === "pagado" && p.huellaPdf))) {
    throw errorPedido(409, "Solo se pueden limpiar pedidos pagados o anulados. Actualiza su estado.");
  }
  const filtro = { ...visible, _id: p._id, codigo, estado };
  // El documento completo y sus adjuntos están en la misma colección. Usar el
  // controlador nativo para poder retirar campos inmutables en una sola operación
  // sin que Mongoose vuelva a insertar los valores predeterminados de un pedido.
  if (soloImagenes) {
    const resultado = await Pedido.collection.updateOne(filtro, [
      { $unset: ["entrega.fotoReferencia", "pago.captura", "cobro.qr", "items.imagenPrincipal"] },
    ]);
    if (resultado.matchedCount !== 1) throw conflicto();
    return detalle(await buscar(codigo, usuario), usuario);
  }
  // Una limpieza simultánea nunca debe volver a insertar una falta ya retirada.
  if (p.pago?.falta) filtro["pago.falta"] = true;
  const resultado = await Pedido.collection.replaceOne(filtro, registroMinimo(p));
  if (resultado.matchedCount !== 1) throw conflicto();
  return { eliminado: true };
}

export const pedidosService = {
  disponible, eliminar,
  crear, listar, avisos, leer, recientes, reportar, confirmar, anular, obtenerPdf,
  bloquear: (codigo, usuario, motivo) => gestionarCuenta(codigo, usuario, bloquearCuenta, motivo),
  desbloquear: (codigo, usuario, oportunidades) => gestionarCuenta(codigo, usuario, desbloquearCuenta, oportunidades),
  eliminarFalta: (codigo, usuario, codigoFalta) => gestionarCuenta(codigo, usuario, eliminarFalta, codigoFalta),
  obtener: async (codigo, usuario) => detalle(await buscar(codigo, usuario), usuario),
};
