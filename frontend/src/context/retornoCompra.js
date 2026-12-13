// Solo se aceptan las páginas de ELECTRONOVA a las que se puede regresar.
const CLAVE = 'electronova.compra.pendiente';
const DURACION = 15 * 60 * 1000;
const productoValido = /^[a-f0-9]{24}$/i;

export function destinoCliente(ruta) {
  if (ruta === '/contacto#consultas') return ruta;
  if (typeof ruta !== 'string') return '/productos';
  return /^\/(carrito|mis-pedidos|pedido\/[a-f0-9]{32})\/?$/i.test(ruta)
    ? ruta.replace(/\/$/, '') : '/productos';
}

export function destinoAdmin(ruta) {
  return typeof ruta === 'string' && /^\/admin\/(?:pedidos|mensajes)(?:\?codigo=[a-f0-9]{32})?$/i.test(ruta)
    ? ruta : '/admin/dashboard';
}

export function descartarIntento() {
  sessionStorage.removeItem(CLAVE);
}

// Se guarda solo el identificador, nunca el precio, la foto ni un carrito anónimo.
export function iniciarAcceso(ruta, idProducto) {
  descartarIntento();
  const volverA = destinoCliente(ruta);
  if (volverA !== '/carrito' || !productoValido.test(idProducto)) return { volverA };
  const intento = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  sessionStorage.setItem(CLAVE, JSON.stringify({ intento, idProducto, fecha: Date.now() }));
  return { volverA, intento };
}

function leerIntento(intento) {
  if (!intento) return null;
  try {
    const datos = JSON.parse(sessionStorage.getItem(CLAVE));
    const edad = Date.now() - datos?.fecha;
    if (datos?.intento === intento && edad >= 0 && edad < DURACION && productoValido.test(datos.idProducto)) {
      return datos;
    }
  } catch { /* Un intento dañado no debe impedir el acceso. */ }
  return null;
}

// Se ejecuta exclusivamente después de que el servidor confirma el acceso.
export function continuarCompra(navigate, estado, cuenta) {
  const destino = destinoCliente(estado?.volverA);
  const datos = leerIntento(estado?.intento);
  const cliente = cuenta?._id || cuenta?.id;
  descartarIntento();
  if (destino === '/carrito' && datos && !datos.cliente && cliente && cuenta.rol?.toUpperCase() === 'CLIENTE') {
    sessionStorage.setItem(CLAVE, JSON.stringify({ ...datos, cliente }));
    navigate(destino, { replace: true, state: { agregarTrasAcceso: datos.intento } });
    return;
  }
  navigate(destino, { replace: true });
}

export function productoPendiente(intento, cliente) {
  const datos = leerIntento(intento);
  return cliente && datos?.cliente === cliente ? datos.idProducto : null;
}
