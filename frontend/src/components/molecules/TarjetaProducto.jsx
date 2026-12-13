import { ChevronRight } from 'lucide-react';
import BotonAgregarCarrito from '../atoms/BotonAgregarCarrito';
import { getProductoImagen } from '../../services/api';
import PrecioProducto from '../atoms/PrecioProducto';
import logo from '../../assets/logo.png';
import './TarjetaProducto.css';

const TarjetaProducto = ({ producto, onClick }) => {
  const categoria = producto.idCategoria?.nombre;

  return (
    <article className="tarjeta-producto">
      <div className="producto-imagen">
        <img
          src={getProductoImagen(producto, logo)}
          alt={producto.nombre}
          loading="lazy"
          decoding="async"
          onError={({ currentTarget }) => {
            if (currentTarget.getAttribute('src') !== logo) currentTarget.src = logo;
          }}
        />
      </div>
      <div className="producto-info">
        {categoria && <span className="producto-categoria">{categoria}</span>}
        <h3 className="producto-titulo" title={producto.nombre}>{producto.nombre}</h3>
        <div className="producto-footer">
          <PrecioProducto precio={producto.precio} className="producto-precio" />
          <button className="producto-ver" type="button" onClick={onClick}
            aria-label={`Ver detalle de ${producto.nombre}`} aria-haspopup="dialog">
            Ver detalle <ChevronRight size={15} aria-hidden="true" />
          </button>
          <BotonAgregarCarrito producto={producto} />
        </div>
      </div>
    </article>
  );
};

export default TarjetaProducto;
