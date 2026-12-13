import { useEffect, useEffectEvent } from 'react';
import { AVISOS_PEDIDOS, pedidosService } from '../services/pedidos.service';

// Un pedido cerrado todavía puede desaparecer. Consultar solo su disponibilidad
// evita volver a descargar el PDF, las fotos y los productos cada vez.
export function useDisponibilidadPedido(codigo, alRetirar, alConsultar) {
  const retirado = useEffectEvent(() => alRetirar());
  const disponible = useEffectEvent(estado => alConsultar?.(estado));
  useEffect(() => {
    if (!codigo) return;
    let reloj;
    let activo;
    function detener() {
      clearTimeout(reloj);
      activo?.abort();
    }
    function programar(demora) {
      if (!document.hidden) reloj = setTimeout(comprobar, demora);
    }
    async function comprobar() {
      if (document.hidden) return;
      const control = new AbortController();
      activo = control;
      try {
        const estado = await pedidosService.disponible(codigo, control.signal);
        if (!control.signal.aborted) disponible(estado);
      } catch (err) {
        if (!control.signal.aborted && [401, 403, 404].includes(err.response?.status)) {
          retirado();
          return;
        }
      }
      if (!control.signal.aborted) programar(20000);
    }
    function actualizar() {
      detener();
      programar(80);
    }
    programar(20000);
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    window.addEventListener('online', actualizar);
    window.addEventListener(AVISOS_PEDIDOS, actualizar);
    return () => {
      detener();
      document.removeEventListener('visibilitychange', actualizar);
      window.removeEventListener('focus', actualizar);
      window.removeEventListener('online', actualizar);
      window.removeEventListener(AVISOS_PEDIDOS, actualizar);
    };
  }, [codigo]);
}
