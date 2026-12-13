import { useEffect, useId, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import VerFoto from './VerFoto';
import './FotoAdjunta.css';

const tipos = ['image/jpeg', 'image/png', 'image/webp'];

export default function FotoAdjunta({ etiqueta, valor, onChange, limite = 5, camara = false,
  onBusyChange, disabled = false, children }) {
  const id = useId();
  const archivo = useRef(null);
  const captura = useRef(null);
  const lector = useRef(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  useEffect(() => () => {
    const actual = lector.current;
    lector.current = null;
    actual?.abort();
  }, []);

  function seleccionar(evento) {
    const foto = evento.target.files?.[0];
    evento.target.value = '';
    if (!foto || lector.current) return;
    if (foto.size >= limite * 1024 * 1024) return setError('La foto debe pesar menos de ' + limite + ' MB.');
    if (!foto.size || !tipos.includes(foto.type)) return setError('Selecciona una foto JPG, PNG o WebP.');
    const carga = new FileReader();
    lector.current = carga;
    setCargando(true);
    onBusyChange?.(true);
    setError('');
    carga.onloadend = async () => {
      if (lector.current !== carga) return;
      try {
        if (typeof carga.result !== 'string') throw new Error();
        const imagen = new Image();
        imagen.src = carga.result;
        await imagen.decode();
        if (lector.current !== carga) return;
        if (imagen.naturalWidth * imagen.naturalHeight > 36_000_000) {
          setError('La resolución supera los 36 megapíxeles. Elige una imagen más pequeña.');
        } else {
          onChange(carga.result);
        }
      } catch {
        if (lector.current === carga) setError('No se pudo leer la imagen. Prueba con otra foto.');
      } finally {
        if (lector.current === carga) {
          lector.current = null;
          setCargando(false);
          onBusyChange?.(false);
        }
      }
    };
    carga.readAsDataURL(foto);
  }

  const entrada = { type: 'file', hidden: true, accept: tipos.join(','), onChange: seleccionar, disabled };
  return (
    <div className="foto-adjunta" role="group" aria-labelledby={id}>
      <strong id={id}>{etiqueta}</strong>
      <span className="fa-limite">JPG, PNG o WebP · Menos de {limite} MB</span>
      <input {...entrada} aria-label={etiqueta} ref={archivo} />
      {camara && <input {...entrada} aria-label={'Tomar ' + etiqueta.toLowerCase()} capture="environment" ref={captura} />}
      {valor && <VerFoto imagen={valor} titulo={etiqueta.replace(/ \(opcional\)$/, '')} previa />}
      <div className="fa-botones">
        <button type="button" disabled={cargando || disabled} onClick={() => archivo.current.click()}>
          <ImagePlus size={17} /> {valor ? 'Cambiar foto' : 'Elegir foto'}
        </button>
        {camara && <button type="button" className="fa-camara" disabled={cargando || disabled} onClick={() => captura.current.click()}>
          <Camera size={17} /> Tomar foto
        </button>}
        {children}
        {valor && <button type="button" className="fa-quitar" disabled={cargando || disabled}
          onClick={() => { onChange(''); setError(''); }} aria-label={'Quitar ' + etiqueta.toLowerCase()}>
          <Trash2 size={16} /> Quitar
        </button>}
      </div>
      {cargando && <span role="status">Leyendo la foto…</span>}
      {error && <span className="fa-error" role="alert">{error}{valor ? ' Se conservó la foto anterior.' : ''}</span>}
    </div>
  );
}
