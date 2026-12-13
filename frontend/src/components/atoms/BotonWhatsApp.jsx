import { useLayoutEffect, useRef } from 'react';
import { telefonoVisible, useWhatsApp } from '../../context/WhatsAppContext';
import './BotonWhatsApp.css';

const CLAVE = 'electronova.posicion-whatsapp';
const ESQUINA = { x: 1, y: 1 };
const limitar = (v, max) => Math.max(0, Math.min(v, max));

function recordar() {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE));
    if ([p?.x, p?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return p;
  } catch { /* Usar la esquina si el navegador no permite guardar la posición. */ }
  return ESQUINA;
}

// Si el contenido llega a la posición preferida, apartarse temporalmente del
// control más cercano. Al volver a quedar libre se recupera la posición elegida.
function huecoDisponible(x, y, ancho, alto, zona) {
  const ocupado = [];
  const selector = 'a[href],button,input,textarea,select,summary,[role="button"],[role="link"]';
  for (const control of document.querySelectorAll(selector)) {
    if (control.closest('.wa-zona, .encabezado, dialog')) continue;
    const r = control.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= zona.top || r.top >= zona.bottom) continue;
    ocupado.push({
      izquierda: r.left - zona.left - (zona.width - ancho) - 6,
      derecha: r.right - zona.left + 6,
      arriba: r.top - zona.top - (zona.height - alto) - 6,
      abajo: r.bottom - zona.top + 6,
    });
  }
  let distancia = Infinity;
  let libre;
  for (const dx of [x, ancho, 0]) {
    const columna = ocupado.filter(r => dx > r.izquierda && dx < r.derecha);
    const alturas = [y, alto, 0, ...columna.flatMap(r => [r.arriba, r.abajo])];
    for (const dy of alturas) {
      if (dy < 0 || dy > alto || columna.some(r => dy > r.arriba && dy < r.abajo)) continue;
      const d = Math.hypot(dx - x, dy - y);
      if (d < distancia) {
        distancia = d;
        libre = { x: dx, y: dy };
      }
      if (!d) return libre;
    }
  }
  return libre;
}

export default function BotonWhatsApp() {
  const { consultas } = useWhatsApp();
  const boton = useRef(null);

  useLayoutEffect(() => {
    const enlace = boton.current;
    if (!enlace) return;
    const zona = enlace.parentElement;
    let preferida = recordar();
    let gesto, espera, cuadro;
    let ignorarClic = false;

    function medidas() {
      const r = zona.getBoundingClientRect();
      return {
        zona: r, ancho: Math.max(0, r.width - enlace.offsetWidth),
        alto: Math.max(0, r.height - enlace.offsetHeight),
      };
    }
    function mostrar(p) {
      enlace.style.visibility = p ? '' : 'hidden';
      if (p) enlace.style.transform = 'translate(' + p.x + 'px, ' + p.y + 'px)';
    }
    function colocar() {
      cuadro = undefined;
      if (gesto) return;
      const { ancho, alto, zona } = medidas();
      mostrar(huecoDisponible(preferida.x * ancho, preferida.y * alto, ancho, alto, zona));
    }
    function programar() {
      if (!cuadro && !gesto) cuadro = requestAnimationFrame(colocar);
    }
    function guardar(x, y) {
      const { ancho, alto } = medidas();
      // Proporciones para que el acceso siga dentro de la pantalla al girarla.
      preferida = { x: ancho ? limitar(x, ancho) / ancho : 1, y: alto ? limitar(y, alto) / alto : 1 };
      try { localStorage.setItem(CLAVE, JSON.stringify(preferida)); } catch { /* Solo en esta página. */ }
      colocar();
    }
    function iniciar(e) {
      if (gesto || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      const r = enlace.getBoundingClientRect();
      ignorarClic = false;
      gesto = {
        id: e.pointerId, inicioX: e.clientX, inicioY: e.clientY,
        offsetX: e.clientX - r.left, offsetY: e.clientY - r.top,
      };
      enlace.setPointerCapture(e.pointerId);
      espera = setTimeout(() => {
        gesto.activo = true;
        ignorarClic = true;
        enlace.classList.add('wa-moviendo');
      }, 350);
    }
    function arrastrar(e) {
      if (gesto?.id !== e.pointerId) return;
      if (!gesto.activo) {
        if (Math.hypot(e.clientX - gesto.inicioX, e.clientY - gesto.inicioY) > 8) ignorarClic = true;
        return;
      }
      const { zona, ancho, alto } = medidas();
      gesto.posicion = {
        x: limitar(e.clientX - gesto.offsetX - zona.left, ancho),
        y: limitar(e.clientY - gesto.offsetY - zona.top, alto),
      };
      mostrar(gesto.posicion);
    }
    function soltar(e) {
      if (!gesto || (e.pointerId != null && gesto.id !== e.pointerId)) return;
      clearTimeout(espera);
      const p = gesto.posicion;
      gesto = null;
      enlace.classList.remove('wa-moviendo');
      if (p && e.type === 'pointerup') guardar(p.x, p.y);
      else programar();
    }
    function teclado(e) {
      if (gesto || e.altKey || e.ctrlKey || e.metaKey) return;
      const teclas = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      const paso = teclas[e.key];
      if (!paso && e.key !== 'Home') return;
      e.preventDefault();
      const { zona, ancho, alto } = medidas();
      if (!paso) return guardar(ancho, alto);
      const r = enlace.getBoundingClientRect();
      const salto = e.shiftKey ? 80 : 24;
      guardar(r.left - zona.left + paso[0] * salto, r.top - zona.top + paso[1] * salto);
    }
    function abrir(e) {
      if (ignorarClic && e.detail !== 0) e.preventDefault();
      ignorarClic = false;
    }

    colocar();
    const dimensiones = new ResizeObserver(programar);
    dimensiones.observe(document.body);
    dimensiones.observe(zona);
    const cambios = new MutationObserver(programar);
    cambios.observe(document.body, { childList: true, subtree: true });
    const eventos = {
      pointerdown: iniciar, pointermove: arrastrar, pointerup: soltar,
      pointercancel: soltar, lostpointercapture: soltar, click: abrir, keydown: teclado,
    };
    for (const [nombre, accion] of Object.entries(eventos)) enlace.addEventListener(nombre, accion);
    window.addEventListener('scroll', programar, true);
    window.addEventListener('blur', soltar);
    return () => {
      clearTimeout(espera);
      cancelAnimationFrame(cuadro);
      dimensiones.disconnect();
      cambios.disconnect();
      for (const [nombre, accion] of Object.entries(eventos)) enlace.removeEventListener(nombre, accion);
      window.removeEventListener('scroll', programar, true);
      window.removeEventListener('blur', soltar);
    };
  }, [consultas]);

  if (!consultas) return null;
  return (
    <div className="wa-zona">
      <a ref={boton} className="boton-whatsapp-flotante"
        href={`https://wa.me/${consultas}`} target="_blank" rel="noopener noreferrer"
        onContextMenu={e => e.preventDefault()} onDragStart={e => e.preventDefault()} draggable={false}
        aria-label={'Consultar por WhatsApp al ' + telefonoVisible(consultas) + ' (abre una nueva ventana)'} aria-describedby="wa-ayuda"
        title={'WhatsApp ' + telefonoVisible(consultas) + ' · Mantén presionado para mover'}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M20.52 3.45A11.83 11.83 0 0 0 12.07 0C5.49 0 .14 5.35.14 11.93c0 2.1.55 4.15 1.6 5.96L.04 24l6.32-1.66a11.9 11.9 0 0 0 5.71 1.46h.01C18.65 23.8 24 18.45 24 11.87c0-3.18-1.24-6.17-3.48-8.42Zm-8.45 18.33c-1.77 0-3.5-.47-5.02-1.37l-.36-.22-3.75.99 1-3.65-.24-.38a9.87 9.87 0 0 1-1.51-5.22c0-5.47 4.44-9.91 9.9-9.91a9.84 9.84 0 0 1 7 2.9 9.84 9.84 0 0 1 2.89 7.01c0 5.45-4.45 9.85-9.91 9.85Zm5.43-7.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.34.22-.64.07-.3-.15-1.26-.46-2.4-1.48a8.98 8.98 0 0 1-1.67-2.08c-.18-.3-.02-.46.13-.61l.45-.52c.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.59-.48-.51-.67-.52h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.09 4.49.71.3 1.27.49 1.7.62.72.23 1.37.2 1.89.12.57-.09 1.76-.72 2.01-1.42.25-.7.25-1.29.18-1.42-.08-.12-.28-.2-.58-.35Z"/>
      </svg>
      </a>
      <span id="wa-ayuda" hidden>Mantén presionado y arrastra. También puedes mover el botón con las flechas y devolverlo a la esquina con la tecla Inicio.</span>
    </div>
  );
}
