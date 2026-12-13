import api from './api';

export function centimosDelPrecio(precio) {
  const [mantisa, exponente = '0'] = String(precio).split('e');
  return Math.round(Number(mantisa + 'e' + (Number(exponente) + 2)));
}

const ruta = codigo => '/pedidos/' + encodeURIComponent(codigo);
const datos = respuesta => respuesta.data;
const escribir = (url, body = {}, signal) => api.post(url, body, {
  signal,
  headers: { 'X-Electronova': 'pedido', ...(body instanceof FormData ? { 'Content-Type': 'multipart/form-data' } : {}) },
}).then(datos);

export const AVISOS_PEDIDOS = 'electronova:avisos-pedidos';

function avisarCambio(respuesta) {
  window.dispatchEvent(new Event(AVISOS_PEDIDOS));
  // Solo se comparte una señal de actualización. El contador lo determina el servidor.
  try {
    localStorage.setItem(AVISOS_PEDIDOS, String(Date.now()));
  } catch { /* La actualización periódica sigue disponible sin almacenamiento. */ }
  return respuesta;
}

export const pedidosService = {
  config: () => api.get('/pedidos/configuracion').then(datos),
  guardarYape(archivo, titular, password) {
    const form = new FormData();
    form.set('archivo', archivo);
    form.set('titular', titular);
    form.set('password', password);
    return escribir('/pedidos/configuracion/yape', form);
  },
  admin: ({ estado, q, page, signal } = {}) =>
    api.get('/pedidos/admin', { params: { estado, q, page }, signal }).then(datos),
  mios: ({ page, signal } = {}) =>
    api.get('/pedidos/mios', { params: { page }, signal }).then(datos),
  recientes: signal => api.get('/pedidos/recientes', { signal }).then(datos),
  avisos: signal => api.get('/pedidos/avisos', { signal }).then(datos),
  leer: (codigo, estado) => escribir(ruta(codigo) + '/leer', { estado }).then(avisarCambio),
  crear(claveSolicitud, lineas, metodo, entrega) {
    const items = lineas.map(({ idProducto, cantidad, precio }) => ({ idProducto, cantidad, precioVisto: precio }));
    return escribir('/pedidos', { claveSolicitud, items, metodo, entrega }).then(avisarCambio);
  },
  obtener: (codigo, signal) => api.get(ruta(codigo), { signal }).then(datos),
  disponible: (codigo, signal) => api.get(ruta(codigo) + '/disponible', { signal }).then(datos),
  eliminar: (codigo, body) => escribir(ruta(codigo) + '/eliminar', body).then(avisarCambio),
  reportar: (codigo, operacion, captura) =>
    escribir(ruta(codigo) + '/reportar', { operacion, captura }).then(avisarCambio),
  bloquear: (codigo, body) => escribir(ruta(codigo) + '/bloquear', body).then(avisarCambio),
  desbloquear: (codigo, body) => escribir(ruta(codigo) + '/desbloquear', body).then(avisarCambio),
  eliminarFalta: (codigo, body) => escribir(ruta(codigo) + '/eliminar-falta', body).then(avisarCambio),
  confirmar: (codigo, body) => escribir(ruta(codigo) + '/confirmar', body).then(avisarCambio),
  anular: (codigo, body) => escribir(ruta(codigo) + '/anular', body).then(avisarCambio),
  async pdf(codigo, signal) {
    const res = await api.get(ruta(codigo) + '/pdf', {
      responseType: 'blob', headers: { Accept: 'application/pdf' }, signal,
    });
    const pdf = res.data;
    if (!(pdf instanceof Blob) || await pdf.slice(0, 5).text() !== '%PDF-') {
      throw new Error('El servidor no devolvió una boleta válida.');
    }
    return new File([pdf], 'Boleta-ELECTRONOVA-' + codigo + '.pdf', { type: 'application/pdf' });
  },
};
