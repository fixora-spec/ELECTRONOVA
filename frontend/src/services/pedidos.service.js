import api from './api';

// El catálogo puede contener más de dos decimales. Se aplica el redondeo del servidor
// antes de multiplicar por las unidades, sin trasladar imprecisiones binarias al total.
export function centimosDelPrecio(precio) {
  const [mantisa, exponente = '0'] = String(precio).split('e');
  return Math.round(Number(mantisa + 'e' + (Number(exponente) + 2)));
}

export const pedidosService = {
  async recientes(signal) {
    const respuesta = await api.get('/pedidos/recientes', { signal });
    return respuesta.data;
  },

  async crearBorrador(claveSolicitud, lineas) {
    const items = lineas.map(({ idProducto, cantidad, precio }) => ({ idProducto, cantidad, precioVisto: precio }));
    const respuesta = await api.post('/pedidos/borrador', { claveSolicitud, items });
    return respuesta.data;
  },

  async enviarPdf(codigo, claveSolicitud) {
    const respuesta = await api.post(`/pedidos/${encodeURIComponent(codigo)}/enviar-pdf`, { claveSolicitud, aceptado: true });
    return respuesta.data;
  },

  async pdf(codigo, signal) {
    const respuesta = await api.get(`/pedidos/${encodeURIComponent(codigo)}/pdf`, {
      responseType: 'blob', headers: { Accept: 'application/pdf' }, signal,
    });
    const contenido = respuesta.data;
    if (!(contenido instanceof Blob) || await contenido.slice(0, 5).text() !== '%PDF-') {
      throw new Error('El archivo recibido no es un PDF válido.');
    }
    return new File([contenido], `Boleta-ELECTRONOVA-${codigo}.pdf`, { type: 'application/pdf' });
  },

  async obtener(codigo, signal) {
    const respuesta = await api.get(`/pedidos/${encodeURIComponent(codigo)}`, { signal });
    return respuesta.data;
  },
};
