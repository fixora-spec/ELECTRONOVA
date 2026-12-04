// Tarjeta de producto en catálogo
import BotonAgregarCarrito from '../atoms/BotonAgregarCarrito';
import { getProductoImagen } from '../../services/api';
import PrecioProducto from '../atoms/PrecioProducto';
import './TarjetaProducto.css';

const TarjetaProducto = ({ producto, onClick }) => {
  return (
    <article className="tarjeta-producto">
      <div className="producto-imagen">
        <img
          src={getProductoImagen(producto)}
          alt={producto.nombre}
          loading="lazy"
          onError={(e) => {
            e.target.src = 'https://via.placeholder.com/300';
          }}
        />
      </div>

      <div className="producto-info">
        <h3 className="producto-titulo">{producto.nombre}</h3>

        <div className="producto-footer">
          <PrecioProducto precio={producto.precio} className="producto-precio" />

          <button
            className="producto-ver"
            type="button"
            onClick={onClick}
          >
            Ver detalle
          </button>
          <BotonAgregarCarrito producto={producto} />
        </div>
      </div>
    </article>
  );
};

export default TarjetaProducto;
