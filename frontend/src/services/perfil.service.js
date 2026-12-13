import api from './api';
import { AVISOS_PEDIDOS } from './pedidos.service';

const ruta = '/usuarios/perfil';
const headers = { 'X-Electronova': 'pedido' };

export const perfilService = {
  async obtener(signal) {
    const { data } = await api.get(ruta, { signal });
    return data;
  },
  async guardar(cambios) {
    const { data } = await api.post(ruta, cambios, { headers });
    return data;
  },
  async leer(codigos, signal) {
    await api.post(ruta + '/leer', { codigos }, { headers, signal });
    window.dispatchEvent(new Event(AVISOS_PEDIDOS));
    // El contenido del perfil y los motivos se quedan en la pestaña actual.
    try { localStorage.setItem(AVISOS_PEDIDOS, String(Date.now())); } catch { /* Se actualizará al consultar. */ }
  },
};
