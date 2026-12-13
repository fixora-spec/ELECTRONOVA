import { useState, useEffect } from 'react';
import { AVISOS_MENSAJES, mensajesService } from '../services/mensajes.service';

// La barra y la bandeja comparten un solo reloj mientras el panel está visible.
export function useAvisosMensajes(usuario, administrador = false) {
  const [contador, setContador] = useState(null);
  const id = usuario?._id || usuario?.id;
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!id) return;
    const obtener = administrador ? mensajesService.avisosAdmin : mensajesService.avisos;
    let totalAnterior;
    let timer;
    let anterior;
    let inicial = true;

    async function leer() {
      const control = new AbortController();
      anterior = control;
      if (administrador && !inicial) setRevision(n => n + 1);
      inicial = false;
      try {
        const { total } = await obtener(control.signal);
        if (control.signal.aborted) return;
        setContador({ id, total });
        if (!administrador && totalAnterior !== undefined && total !== totalAnterior) {
          window.dispatchEvent(new CustomEvent(AVISOS_MENSAJES, { detail: 'contador' }));
        }
        totalAnterior = total;
      } catch { /* Conservar el último total si el servidor no está disponible. */ }
      if (!control.signal.aborted && !document.hidden) timer = setTimeout(leer, 30000);
    }

    function detener() {
      clearTimeout(timer);
      anterior?.abort();
    }

    function activar(evento) {
      if (evento?.detail === 'contador') return;
      detener();
      if (!document.hidden) timer = setTimeout(leer, 100);
    }

    function sincronizar(evento) {
      if (evento.key === AVISOS_MENSAJES) activar();
    }

    activar();
    window.addEventListener('focus', activar);
    window.addEventListener('storage', sincronizar);
    document.addEventListener('visibilitychange', activar);
    window.addEventListener(AVISOS_MENSAJES, activar);
    window.addEventListener('online', activar);
    return () => {
      detener();
      window.removeEventListener('focus', activar);
      window.removeEventListener('storage', sincronizar);
      document.removeEventListener('visibilitychange', activar);
      window.removeEventListener(AVISOS_MENSAJES, activar);
      window.removeEventListener('online', activar);
    };
  }, [id, administrador]);
  return { pendientes: id && contador?.id === id ? contador.total : 0, revision };
}
