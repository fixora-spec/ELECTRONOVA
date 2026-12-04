import { useEffect, useRef, useState } from 'react';
import { pedidosService } from '../../services/pedidos.service';
import PrecioProducto from '../atoms/PrecioProducto';

const codigoValido = /^[a-f\d]{32}$/i;
const nombreBoleta = /^Boleta-ELECTRONOVA-([a-f\d]{32})(?:\s*\(\d+\))?\.pdf$/i;
const moneda = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const fecha = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });

async function comparar(archivo, oficial, huellaAnterior) {
  let recibido;
  if (archivo.size === oficial.size) {
    const [a, b] = await Promise.all([archivo.arrayBuffer(), oficial.arrayBuffer()]);
    recibido = a;
    const original = new Uint8Array(b);
    if (new Uint8Array(a).every((byte, i) => byte === original[i])) {
      return 'Coincide. El archivo es idéntico al original de ELECTRONOVA.';
    }
  }
  if (huellaAnterior) {
    if (!globalThis.crypto?.subtle) {
      return 'No coincide con el original actual. Usa HTTPS o localhost para comprobar también la versión anterior.';
    }
    // MongoDB limita cada documento de pedido a 16 MiB, incluido el PDF archivado.
    if (archivo.size < 16 * 1024 * 1024) {
      const bytes = recibido || await archivo.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
      if (hex === huellaAnterior) return 'Coincide con el original archivado antes del bloqueo de edición.';
    }
  }
  return 'No coincide con el original de ELECTRONOVA. Revisa el código y el archivo que elegiste.';
}

export default function VerificarBoleta() {
  const [codigo, setCodigo] = useState('');
  const [archivo, setArchivo] = useState(null);
  const [recientes, setRecientes] = useState([]);
  const [original, setOriginal] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState('');
  const [error, setError] = useState('');
  const solicitud = useRef(null);
  const urlOriginal = useRef(null);
  const selectorArchivo = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    pedidosService.recientes(controller.signal).then((pedidos) => {
      if (!controller.signal.aborted && Array.isArray(pedidos)) setRecientes(pedidos);
    }).catch(() => {
      // La consulta individual sigue disponible cuando la lista reciente no se puede cargar.
    });
    return () => {
      controller.abort();
      solicitud.current?.abort();
      if (urlOriginal.current) URL.revokeObjectURL(urlOriginal.current);
    };
  }, []);

  function cambiarEntrada(nuevoCodigo, nuevoArchivo) {
    solicitud.current?.abort();
    solicitud.current = null;
    setCargando(false);
    setError('');
    setResultado('');
    const normalizado = nuevoCodigo.trim().toLowerCase();
    if (normalizado !== original?.codigo) {
      if (urlOriginal.current) URL.revokeObjectURL(urlOriginal.current);
      urlOriginal.current = null;
      setOriginal(null);
    }
    setCodigo(normalizado);
    setArchivo(nuevoArchivo);
    if (!nuevoArchivo && selectorArchivo.current) selectorArchivo.current.value = '';
  }

  async function consultar(evento) {
    evento.preventDefault();
    if (solicitud.current || !codigoValido.test(codigo)) return;
    const controller = new AbortController();
    solicitud.current = controller;
    setCargando(true);
    setError('');
    setResultado('');
    try {
      let ficha = original;
      if (!ficha || ficha.codigo !== codigo) {
        // Al solicitar el PDF se archiva, si procede, el original protegido de un pedido anterior.
        const pdf = await pedidosService.pdf(codigo, controller.signal);
        if (controller.signal.aborted) return;
        const pedido = await pedidosService.obtener(codigo, controller.signal);
        if (controller.signal.aborted) return;
        if (pedido.codigo !== codigo || !Number.isFinite(pedido.total)) throw new Error();
        urlOriginal.current = URL.createObjectURL(pdf);
        ficha = { codigo, total: pedido.total, huellaAnterior: pedido.huellaPdfAnterior, pdf, url: urlOriginal.current };
        setOriginal(ficha);
      }
      if (archivo) {
        const mensaje = await comparar(archivo, ficha.pdf, ficha.huellaAnterior);
        if (!controller.signal.aborted) setResultado(mensaje);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.response?.status === 404 ? 'No encontramos una boleta con ese código.' : 'No se pudo completar la consulta. Vuelve a intentarlo.');
      }
    } finally {
      if (solicitud.current === controller) {
        solicitud.current = null;
        setCargando(false);
      }
    }
  }

  return (
    <section className="admin-boleta" aria-labelledby="verificar-boleta">
      <h2 id="verificar-boleta">Verificar boleta</h2>
      {recientes.length > 0 && <label>Pedidos recientes
        <select value={recientes.some((item) => item.codigo === codigo) ? codigo : ''}
          onChange={(e) => cambiarEntrada(e.target.value, null)}>
          <option value="">Selecciona un pedido</option>
          {recientes.map((item) => <option key={item.codigo} value={item.codigo}>
            {fecha.format(new Date(item.fecha))} · {moneda.format(item.total)} · {item.codigo.slice(-8)}
          </option>)}
        </select>
      </label>}
      <form onSubmit={consultar}>
        <label>Código del pedido
          <input type="text" autoCapitalize="none" autoComplete="off" spellCheck={false} required
            value={codigo} placeholder="32 caracteres" pattern="[a-fA-F0-9]{32}"
            onChange={(e) => cambiarEntrada(e.target.value, archivo)} />
        </label>
        <label>PDF recibido (opcional)
          <input ref={selectorArchivo} type="file" accept="application/pdf,.pdf" onChange={(e) => {
            const nuevo = e.target.files[0] || null;
            cambiarEntrada(nombreBoleta.exec(nuevo?.name || '')?.[1] || codigo, nuevo);
          }} />
        </label>
        <button className="btn-action btn-primary-action" type="submit" disabled={cargando || !codigoValido.test(codigo)}>
          {cargando ? 'Consultando…' : archivo ? 'Comparar con el original' : 'Consultar original'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {original && <div className="admin-boleta-original">
        <div><strong>Total registrado </strong><PrecioProducto precio={original.total} className="admin-boleta-total" /></div>
        <p>Código del pedido <code>{original.codigo}</code></p>
        <div className="admin-boleta-enlaces">
          <a href={original.url} target="_blank" rel="noopener noreferrer">Abrir PDF original</a>
          <a href={original.url} download={original.pdf.name}>Descargar original</a>
        </div>
      </div>}
      {resultado && <p role="status">{resultado}</p>}
    </section>
  );
}
