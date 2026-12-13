import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, Minus, Move, Plus, ScanFace, X } from 'lucide-react';
import './EncuadrePerfil.css';

const INICIO = { x: 0, y: 0, zoom: 1 };
const acotar = (valor, margen) => Math.max(-margen, Math.min(margen, valor));

// Las distancias usan el lado corto de la imagen como unidad. El encuadre se
// conserva al girar el teléfono y al cambiar el tamaño de la ventana.
function limitar(imagen, { x, y, zoom }) {
  const escala = Math.max(1, Math.min(4, zoom));
  const lado = Math.min(imagen.naturalWidth, imagen.naturalHeight);
  return {
    x: acotar(x, (imagen.naturalWidth / lado - 1 / escala) / 2),
    y: acotar(y, (imagen.naturalHeight / lado - 1 / escala) / 2),
    zoom: escala,
  };
}

export default function EncuadrePerfil({ origen, inicial, aplicar, cancelar }) {
  const modal = useRef(null);
  const lienzo = useRef(null);
  const punteros = useRef(new Map());
  const ayuda = useId();
  const [imagen, setImagen] = useState(null);
  const [vista, setVista] = useState(inicial ?? INICIO);
  const [error, setError] = useState('');

  useEffect(() => {
    const ventana = modal.current;
    ventana.showModal();
    const foto = new Image();
    foto.onload = () => setImagen(foto);
    foto.onerror = () => setError('No pudimos abrir la foto. Elige otro archivo.');
    foto.src = origen;
    return () => {
      foto.onload = foto.onerror = null;
      ventana.close();
    };
  }, [origen]);

  useLayoutEffect(() => {
    if (!imagen) return;
    const canvas = lienzo.current;
    const ctx = canvas.getContext('2d');
    const lado = Math.min(imagen.naturalWidth, imagen.naturalHeight);
    const recorte = lado / vista.zoom;
    const izquierda = (imagen.naturalWidth - recorte) / 2 - vista.x * lado;
    const arriba = (imagen.naturalHeight - recorte) / 2 - vista.y * lado;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imagen, izquierda, arriba, recorte, recorte, 0, 0, canvas.width, canvas.height);
  }, [imagen, vista]);

  function escalar(zoom) {
    if (imagen) setVista(anterior => limitar(imagen, { ...anterior, zoom }));
  }

  function desplazar(dx, dy, escala = 1) {
    if (imagen) setVista(previa => limitar(imagen, {
      x: previa.x + dx / previa.zoom, y: previa.y + dy / previa.zoom,
      zoom: previa.zoom * escala,
    }));
  }

  function empezar(e) {
    if (e.button !== 0 || punteros.current.size === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function arrastrar(e) {
    const inicio = punteros.current.get(e.pointerId);
    if (!inicio) return;
    const otro = [...punteros.current.values()].find(p => p !== inicio);
    const ancho = e.currentTarget.getBoundingClientRect().width;
    const dx = (e.clientX - inicio.x) / ancho;
    const dy = (e.clientY - inicio.y) / ancho;
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!otro) return desplazar(dx, dy);
    const antes = Math.hypot(inicio.x - otro.x, inicio.y - otro.y);
    const ahora = Math.hypot(e.clientX - otro.x, e.clientY - otro.y);
    if (antes > 5) desplazar(dx / 2, dy / 2, ahora / antes);
  }

  function teclado(e) {
    const pasos = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const paso = pasos[e.key];
    if (!paso) return;
    e.preventDefault();
    const avance = e.shiftKey ? .1 : .02;
    desplazar(paso[0] * avance, paso[1] * avance);
  }

  function confirmar() {
    try {
      // La máscara es solo visual. Se envía el cuadrado sin guías ni bordes.
      const foto = lienzo.current.toDataURL('image/jpeg', .94);
      if (!foto.startsWith('data:image/jpeg;base64,')) throw new Error();
      aplicar(foto, { origen, inicial: vista });
    } catch {
      setError('No se pudo recortar la foto. Prueba con una imagen más pequeña.');
    }
  }

  return (
    <dialog className="pc-encuadre" ref={modal} aria-labelledby="pc-encuadre-titulo"
      onCancel={e => { e.preventDefault(); e.stopPropagation(); cancelar(); }}>
      <div className="pc-ed-cabecera">
        <h2 id="pc-encuadre-titulo">Ajusta tu foto de perfil</h2>
        <button type="button" aria-label="Cerrar editor" onClick={cancelar}><X size={20} /></button>
      </div>
      <div className="pc-ed-cuerpo">
        <p id={ayuda}><Move size={17} aria-hidden="true" /> Amplía la foto y arrástrala o usa las flechas para moverla.</p>
        <div className="pc-ed-fondo">
          <div className="pc-ed-circulo">
            <canvas ref={lienzo} className="pc-recorte" width={512} height={512} tabIndex={0}
              aria-label="Encuadre de tu foto" aria-describedby={ayuda}
              onKeyDown={teclado} onPointerDown={empezar} onPointerMove={arrastrar}
              onLostPointerCapture={e => punteros.current.delete(e.pointerId)} />
          </div>
        </div>
        <div className="pc-ed-zoom">
          <button type="button" aria-label="Alejar foto" disabled={!imagen || vista.zoom <= 1}
            onClick={() => escalar(vista.zoom - .1)}><Minus size={18} /></button>
          <input type="range" aria-label="Zoom de la foto" min="1" max="4" step=".01"
            value={vista.zoom} disabled={!imagen} aria-valuetext={Math.round(vista.zoom * 100) + '%'}
            onChange={e => escalar(e.target.valueAsNumber)} />
          <button type="button" aria-label="Acercar foto" disabled={!imagen || vista.zoom >= 4}
            onClick={() => escalar(vista.zoom + .1)}><Plus size={18} /></button>
        </div>
        <div className="pc-ed-estado">
          <span>Zoom {Math.round(vista.zoom * 100)}%</span>
          <button type="button" disabled={!imagen} onClick={() => setVista(INICIO)}>
            <ScanFace size={18} /> Centrar
          </button>
        </div>
        {error && <p role="alert" className="pc-error">{error}</p>}
      </div>
      <div className="pc-ed-pie">
        <button type="button" onClick={cancelar}>Cancelar</button>
        <button type="button" className="pc-ed-aplicar" disabled={!imagen} onClick={confirmar}>
          <Check size={18} /> Aplicar recorte
        </button>
      </div>
    </dialog>
  );
}
