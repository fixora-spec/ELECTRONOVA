import api from './api';

const raiz = '/mensajes';
const datos = res => res.data;
const get = (ruta, signal, params) => api.get(raiz + ruta, { signal, params }).then(datos);
const post = (ruta, body, signal) => api.post(raiz + ruta, body, {
  signal, headers: { 'X-Electronova': 'mensaje' },
}).then(datos);
export const marcaConsulta = consulta => consulta?.codigo ? consulta.codigo + '.' + consulta.version : undefined;
const id = codigo => '/' + encodeURIComponent(codigo);
export const AVISOS_MENSAJES = 'electronova:avisos-mensajes';

function cambio(valor) {
  window.dispatchEvent(new Event(AVISOS_MENSAJES));
  try { localStorage.setItem(AVISOS_MENSAJES, String(Date.now())); } catch { /* Hay actualización periódica. */ }
  return valor;
}

export const mensajesService = {
  solicitarCodigo: correo => post('/invitado/codigo', { correo }),
  vincular: clave => post('/mios/vincular', { clave }).then(cambio),
  crear: (body, esCliente) => post(esCliente ? '/mios' : '/invitado', body).then(cambio),
  consultarInvitado: (clave, signal, desde) => post('/invitado/consultar', { clave, desde }, signal),
  mios: ({ page, signal } = {}) => get('/mios', signal, { page }),
  detalle: (codigo, signal, desde) => get('/mios' + id(codigo), signal, { desde }),
  leer: (codigo, version) => post('/mios' + id(codigo) + '/leer', { version }).then(cambio),
  contestar: (codigo, body) => post('/mios' + id(codigo) + '/responder', body).then(cambio),
  avisos: signal => get('/avisos', signal),
  soporte: (signal, desde) => get('/soporte', signal, { desde }),
  apelar: body => post('/soporte', body),
  avisosAdmin: signal => get('/admin/avisos', signal),
  admin: ({ estado, tipo, q, page, signal } = {}) => get('/admin', signal, { estado, tipo, q, page }),
  detalleAdmin: (codigo, signal) => get('/admin' + id(codigo), signal),
  responder: (codigo, body) => post('/admin' + id(codigo) + '/responder', body).then(cambio),
  cerrar: (codigo, body) => post('/admin' + id(codigo) + '/cerrar', body).then(cambio),
  eliminar: (codigo, body) => post('/admin' + id(codigo) + '/eliminar', body).then(cambio),
  desbloquear: (codigo, body) => post('/admin' + id(codigo) + '/desbloquear', body).then(cambio),
  eliminarFalta: (codigo, body) => post('/admin' + id(codigo) + '/eliminar-falta', body).then(cambio),
};
