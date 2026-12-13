import { useEffect, useState } from 'react';
import { AVISOS_PEDIDOS, pedidosService } from '../services/pedidos.service';
import { useAuth } from './useAuth';

const INTERVALO = 15000;
const VACIO = { total: 0, pagados: 0, anulados: 0, faltas: 0 };

// Solo hay una cabecera activa. El contador incluye todas las páginas de la bandeja.
export function useAvisosPedidos() {
  const { user } = useAuth();
  const [contador, setContador] = useState(null);
  useEffect(() => {
    if (!user) return;
    let timer;
    let solicitud;
    let anterior;
    async function consultar() {
      if (document.hidden) return;
      const control = new AbortController();
      solicitud = control;
      try {
        const resumen = { ...VACIO, ...await pedidosService.avisos(control.signal) };
        if (control.signal.aborted) return;
        setContador({ user, resumen });
        const clave = [resumen.total, resumen.pagados, resumen.anulados, resumen.faltas].join('/');
        if (anterior !== undefined && clave !== anterior) {
          // Una novedad de otra cuenta también debe refrescar el listado abierto.
          window.dispatchEvent(new CustomEvent(AVISOS_PEDIDOS, { detail: 'contador' }));
        }
        anterior = clave;
      } catch { /* Mantener el último valor conocido mientras vuelve la conexión. */ }
      if (!control.signal.aborted && !document.hidden) timer = setTimeout(consultar, INTERVALO);
    }
    function actualizar(evento) {
      if (evento?.detail === 'contador') return;
      if (evento?.type === AVISOS_PEDIDOS) anterior = undefined;
      solicitud?.abort();
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(consultar, 50);
    }
    function sincronizar(evento) {
      if (evento.key === AVISOS_PEDIDOS) window.dispatchEvent(new Event(AVISOS_PEDIDOS));
    }
    actualizar();
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    window.addEventListener('online', actualizar);
    window.addEventListener('storage', sincronizar);
    window.addEventListener(AVISOS_PEDIDOS, actualizar);
    return () => {
      clearTimeout(timer);
      solicitud?.abort();
      document.removeEventListener('visibilitychange', actualizar);
      window.removeEventListener('focus', actualizar);
      window.removeEventListener('online', actualizar);
      window.removeEventListener('storage', sincronizar);
      window.removeEventListener(AVISOS_PEDIDOS, actualizar);
    };
  }, [user]);
  // No reutilizar cifras de otra sesión, ni siquiera durante el primer render.
  return contador && contador.user === user ? contador.resumen : VACIO;
}

// Solo se usa en el detalle visible. Consultar el listado nunca marca los pedidos.
export function useLeerPedido(pedido) {
  const { user } = useAuth();
  const { codigo, estado, sinLeer } = pedido || {};
  useEffect(() => {
    if (!user || !codigo || !sinLeer) return;
    let vigente = true;
    let enCurso = false;
    let timer;
    async function leer() {
      if (!vigente || enCurso || document.hidden) return;
      enCurso = true;
      clearTimeout(timer);
      try {
        await pedidosService.leer(codigo, estado);
        vigente = false;
      } catch (error) {
        if ([401, 403, 404].includes(error.response?.status)) vigente = false;
        if (vigente) timer = setTimeout(leer, INTERVALO);
      } finally {
        enCurso = false;
      }
    }
    timer = setTimeout(leer, 0);
    document.addEventListener('visibilitychange', leer);
    window.addEventListener('online', leer);
    return () => {
      vigente = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', leer);
      window.removeEventListener('online', leer);
    };
  }, [user, codigo, estado, sinLeer]);
}
