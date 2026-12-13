import { useId, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Image, Maximize2, Minus, Plus, RotateCw, Scan, Undo2, X } from 'lucide-react';
import './FotoAdjunta.css';
import './VerFoto.css';

const inicial = { ancho: 0, alto: 0, marcoX: 0, marcoY: 0, giro: 0, escala: 1, x: 0, y: 0 };
const limitar = (n, min, max) => Math.max(min, Math.min(n, max));

function medidas(vista) {
  const { ancho, alto, marcoX, marcoY, giro } = vista;
  const w = giro % 180 ? alto : ancho;
  const h = giro % 180 ? ancho : alto;
  const lista = Boolean(w && h && marcoX && marcoY);
  const ajuste = lista ? Math.min(marcoX / w, marcoY / h) : 1;
  return { w, h, lista, ajuste, min: Math.min(1, ajuste), max: Math.max(1, 8 * ajuste) };
}

// Trabajar en píxeles CSS desde el centro del marco permite mantener bajo el
// puntero el mismo punto de la foto al usar la rueda o mover dos dedos.
function transformar(anterior, accion) {
  const vista = { ...anterior, ...accion.dimensiones };
  if (accion.tipo === 'girar') vista.giro = (vista.giro + 90) % 360;
  if (accion.tipo === 'reiniciar') vista.giro = 0;
  const { w, h, lista, ajuste, min, max } = medidas(vista);
  if (!lista) return vista;

  const { tipo, origen, destino, factor, valor } = accion;
  let { escala, x, y } = vista;
  if (tipo === 'reiniciar' || tipo === 'ajustar') {
    escala = ajuste;
    x = y = 0;
  } else if (tipo === 'girar' || tipo === 'medir') {
    const previa = medidas(anterior);
    const nueva = previa.lista ? limitar(escala * ajuste / previa.ajuste, min, max) : ajuste;
    if (tipo === 'girar') [x, y] = [-y, x];
    x *= nueva / escala;
    y *= nueva / escala;
    escala = nueva;
  } else {
    const desde = origen ?? { x: 0, y: 0 };
    const hasta = destino ?? desde;
    const nueva = tipo === 'alternar'
      ? (Math.abs(escala - ajuste) < .0001 ? ajuste * 2.5 : ajuste)
      : limitar(valor ?? escala * (factor ?? 1), min, max);
    x = hasta.x + (x - desde.x) * nueva / escala;
    y = hasta.y + (y - desde.y) * nueva / escala;
    escala = nueva;
  }
  const margenX = Math.max(0, (w * escala - vista.marcoX) / 2);
  const margenY = Math.max(0, (h * escala - vista.marcoY) / 2);
  return { ...vista, escala, x: limitar(x, -margenX, margenX), y: limitar(y, -margenY, margenY) };
}

const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function punto(e) {
  const caja = e.currentTarget.getBoundingClientRect();
  return { x: e.clientX - caja.left - caja.width / 2, y: e.clientY - caja.top - caja.height / 2 };
}

function Accion({ nombre, tecla, ...props }) {
  return <button type="button" aria-label={nombre} title={tecla ? nombre + ' (' + tecla + ')' : nombre} {...props} />;
}

export function VisorFoto({ imagen, titulo, cerrar }) {
  const modal = useRef(null);
  const marco = useRef(null);
  const punteros = useRef(new Map());
  const ultimoToque = useRef(null);
  const id = useId();
  const [vista, mover] = useReducer(transformar, inicial);
  const [error, setError] = useState(false);
  const { lista, ajuste, min, max } = medidas(vista);
  const { ancho, alto, escala, x, y, giro } = vista;
  const ampliada = escala > ajuste + .0001;

  useLayoutEffect(() => {
    const ventana = modal.current;
    const zona = marco.current;
    ventana.showModal();
    zona.focus({ preventScroll: true });
    const tamano = new ResizeObserver(([{ contentRect }]) => {
      mover({ tipo: 'medir', dimensiones: { marcoX: contentRect.width, marcoY: contentRect.height } });
    });
    tamano.observe(zona);
    function rueda(e) {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 18);
      mover({ origen: punto(e), factor: Math.exp(limitar(-delta / 460, -.5, .5)) });
    }
    zona.addEventListener('wheel', rueda, { passive: false });
    return () => {
      zona.removeEventListener('wheel', rueda);
      tamano.disconnect();
      ventana.close();
    };
  }, []);

  function empezar(e) {
    if (e.button !== 0 || punteros.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const posicion = punto(e);
    const doble = punteros.current.size > 0;
    if (doble) {
      ultimoToque.current = null;
      for (const p of punteros.current.values()) p.arrastre = true;
    }
    punteros.current.set(e.pointerId, { posicion, inicio: posicion, arrastre: doble, hora: e.timeStamp });
  }
  function arrastrar(e) {
    const actual = punteros.current.get(e.pointerId);
    if (!actual) return;
    const otro = [...punteros.current.values()].find(p => p !== actual)?.posicion;
    const origen = actual.posicion;
    const destino = punto(e);
    actual.posicion = destino;
    if (distancia(destino, actual.inicio) > 5) actual.arrastre = true;
    if (!otro) return mover({ origen, destino });
    const antes = distancia(origen, otro);
    if (antes > 5) mover({ origen: medio(origen, otro), destino: medio(destino, otro),
      factor: distancia(destino, otro) / antes });
  }
  function terminar(e) {
    const actual = punteros.current.get(e.pointerId);
    punteros.current.delete(e.pointerId);
    if (!actual) return;
    const previo = ultimoToque.current;
    ultimoToque.current = null;
    if (e.type !== 'pointerup' || actual.arrastre || e.timeStamp - actual.hora > 300) return;
    if (previo && e.timeStamp - previo.hora < 350 && distancia(previo.posicion, actual.posicion) < 30) {
      mover({ tipo: 'alternar', origen: actual.posicion });
    } else ultimoToque.current = actual;
  }

  function teclado(e) {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    const paso = e.shiftKey ? 100 : 36;
    const comandos = {
      ArrowLeft: { destino: { x: -paso, y: 0 } }, ArrowRight: { destino: { x: paso, y: 0 } },
      ArrowUp: { destino: { x: 0, y: -paso } }, ArrowDown: { destino: { x: 0, y: paso } },
      '+': { factor: 1.25 }, '=': { factor: 1.25 }, '-': { factor: .8 },
      '0': { tipo: 'reiniciar' }, '1': { valor: 1 }, r: { tipo: 'girar' }, f: { tipo: 'ajustar' },
    };
    const orden = comandos[e.key];
    if (orden) { e.preventDefault(); mover(orden); }
  }

  return createPortal(
    <dialog ref={modal} className="fa-visor" aria-labelledby={id}
      onKeyDown={teclado} onClick={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); cerrar(); }}
      onClose={e => e.stopPropagation()}>
      <div className="fa-titulo">
        <Image size={22} aria-hidden="true" />
        <div>
          <strong id={id} title={titulo}>{titulo}</strong>
          {lista && <small>{ancho} × {alto} px{giro !== 0 && ' · ' + giro + '°'}</small>}
        </div>
      </div>
      <div ref={marco} className={'fa-lienzo' + (ampliada ? ' fa-zoom' : '')} tabIndex={0}
        role="group" aria-label="Imagen interactiva" aria-describedby={id + '-ayuda'}
        onPointerDown={empezar} onPointerMove={arrastrar} onPointerUp={terminar}
        onPointerCancel={terminar} onLostPointerCapture={terminar}>
        {error ? <p role="alert">No se pudo abrir la imagen.</p> :
          <img src={imagen} alt={titulo} draggable="false" onError={() => setError(true)}
            onLoad={e => mover({ tipo: 'medir', dimensiones: { ancho: e.target.naturalWidth, alto: e.target.naturalHeight } })}
            style={{ visibility: lista ? 'visible' : 'hidden',
              transform: 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px) rotate(' + giro + 'deg) scale(' + escala + ')' }} />}
      </div>
      <div className="fa-controles">
        <div className="fa-herramientas" role="group" aria-label="Controles de zoom">
          <Accion nombre="Alejar" tecla="−" disabled={!lista || escala <= min} onClick={() => mover({ factor: .8 })}>
            <Minus size={20} />
          </Accion>
          <input type="range" aria-label="Nivel de zoom" min={min} max={max} step="any" value={escala}
            aria-valuetext={Math.round(escala * 100) + '%'} disabled={!lista}
            onChange={e => mover({ valor: e.target.valueAsNumber })} />
          <output aria-label="Zoom">{Math.round(escala * 100)}%</output>
          <Accion nombre="Acercar" tecla="+" disabled={!lista || escala >= max} onClick={() => mover({ factor: 1.25 })}>
            <Plus size={20} />
          </Accion>
          <span className="fa-separa" aria-hidden="true" />
          <Accion nombre="Ajustar a la pantalla" tecla="F" disabled={!lista} onClick={() => mover({ tipo: 'ajustar' })}>
            <Scan size={20} /><span>Ajustar</span>
          </Accion>
          <Accion nombre="Tamaño real" tecla="1" disabled={!lista} onClick={() => mover({ valor: 1 })}>1:1</Accion>
        </div>
        <p id={id + '-ayuda'}>
          <span>Doble toque o doble clic para ampliar · Arrastra para mover</span>
          <span>· Zoom con rueda o dos dedos · Flechas para mover</span>
        </p>
      </div>
      <div className="fa-barra">
        <Accion nombre="Girar a la derecha" tecla="R" disabled={!lista} onClick={() => mover({ tipo: 'girar' })}>
          <RotateCw size={20} /><span>Girar</span>
        </Accion>
        <Accion nombre="Restablecer vista" tecla="0" disabled={!lista} onClick={() => mover({ tipo: 'reiniciar' })}>
          <Undo2 size={20} /><span>Restablecer</span>
        </Accion>
        <Accion nombre="Cerrar imagen" tecla="Esc" onClick={cerrar}><X size={22} /></Accion>
      </div>
    </dialog>, document.body,
  );
}

export default function VerFoto({ imagen, titulo, previa = false }) {
  const [abierto, abrir] = useState(false);
  if (!imagen) return null;
  return (
    <div className="fa-vista">
      <button className="fa-abrir" type="button" onClick={() => abrir(true)}
        aria-label={'Ampliar ' + titulo.toLowerCase()} aria-haspopup="dialog">
        <img alt="" src={imagen} loading="lazy" />
        <span>{previa ? 'Vista previa' : titulo}<small>{previa ? 'Ampliar foto' : 'Ver imagen'}</small></span>
        <Maximize2 size={17} aria-hidden="true" />
      </button>
      {abierto && <VisorFoto imagen={imagen} titulo={titulo} cerrar={() => abrir(false)} />}
    </div>
  );
}
