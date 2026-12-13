import { useRef, useState } from 'react';
import { fotoDisponible, resolveImageUrl } from '../../services/api';
import logo from '../../assets/logo.png';

function mostrarLogo({ currentTarget }) {
  if (currentTarget.getAttribute('src') !== logo) currentTarget.src = logo;
}

const GaleriaProducto = ({ producto }) => {
  const [indiceActivo, setIndiceActivo] = useState(0);
  const inicio = useRef(null);
  if (!producto) return null;

  const imagenes = producto.imagenes?.length
    ? producto.imagenes.filter(img => fotoDisponible(img.ubicacion)).slice(0, 3)
    : [{ ubicacion: producto.imagenPrincipal }];
  const actual = indiceActivo < imagenes.length ? indiceActivo : 0;

  function cambiarVista(evento) {
    const origen = inicio.current;
    inicio.current = null;
    if (!origen || imagenes.length < 2) return;
    const fin = evento.changedTouches[0];
    const avance = origen.clientX - fin.clientX;
    if (Math.abs(avance) < 42 || Math.abs(avance) < Math.abs(origen.clientY - fin.clientY)) return;
    setIndiceActivo((actual + (avance > 0 ? 1 : -1) + imagenes.length) % imagenes.length);
  }

  return (
    <div className="detalle-galeria" role="group" aria-label="Fotos del producto">
      <div className="imagen-principal-contenedor"
        onTouchStart={e => { inicio.current = e.touches.length === 1 ? e.touches[0] : null; }}
        onTouchEnd={cambiarVista}>
        <img
          src={resolveImageUrl(imagenes[actual]?.ubicacion, logo)}
          alt={producto.nombre}
          className="imagen-principal-detalle"
          onError={mostrarLogo}
        />
      </div>
      {imagenes.length > 1 && (
        <div className="miniaturas-contenedor">
          {imagenes.map((img, index) => (
            <button
              key={img._id || index}
              type="button"
              className={`miniatura-item ${index === actual ? 'activa' : ''}`}
              onClick={() => setIndiceActivo(index)}
              aria-label={`Ver imagen ${index + 1} de ${imagenes.length}`}
              aria-pressed={index === actual}
            >
              <img src={resolveImageUrl(img.ubicacion, logo)} alt="" onError={mostrarLogo} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default GaleriaProducto;
