// Modal de detalle de producto
import { useEffect, useRef } from 'react';
import './ModalProductoDetalle.css';

import BotonAgregarCarrito from '../atoms/BotonAgregarCarrito';
import BotonCerrarModal from '../atoms/BotonCerrarModal';
import PrecioProducto from '../atoms/PrecioProducto';
import EtiquetaEstado from '../atoms/EtiquetaEstado';
import GaleriaProducto from '../molecules/GaleriaProducto';
import SeccionDetalleProducto from '../molecules/SeccionDetalleProducto';

export default function ModalProductoDetalle({ producto, onClose }) {
  const dialogo = useRef(null);

  useEffect(() => {
    if (!producto) return;
    const ventana = dialogo.current;
    const desbordamiento = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ventana.showModal();
    return () => {
      ventana.close();
      document.body.style.overflow = desbordamiento;
    };
  }, [producto]);

  if (!producto) return null;

  return (
    <dialog ref={dialogo} className="modal-detalle-overlay" aria-labelledby="titulo-ficha"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onCancel={e => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          onClose();
        }
      }}>
      <div className="modal-detalle-contenido">
        <BotonCerrarModal onClick={onClose} />

        <div className="modal-detalle-grid">
          {/* Galería */}
          <div className="modal-detalle-galeria">
            <GaleriaProducto producto={producto} />
          </div>

          {/* Información del producto */}
          <div className="detalle-info">
            <span className="detalle-categoria">
              {producto.idCategoria?.nombre || 'Producto'}
            </span>

            <h2 id="titulo-ficha" className="detalle-titulo">{producto.nombre}</h2>

            <div className="detalle-precio-estado">
              <PrecioProducto precio={producto.precio} />
              <EtiquetaEstado estado={producto.estado} />
            </div>

            {producto.descripcionCorta && (
              <p className="detalle-descripcion-corta">{producto.descripcionCorta}</p>
            )}

            <BotonAgregarCarrito producto={producto} />

            <hr className="detalle-separador" />

            <div className="detalle-secciones">
              {producto.descripcionCompleta && (
                <SeccionDetalleProducto
                  titulo="Descripción"
                  contenido={producto.descripcionCompleta}
                />
              )}

              {producto.caracteristicas && (
                <SeccionDetalleProducto
                  titulo="Características"
                  contenido={producto.caracteristicas}
                />
              )}

              {producto.especificacionesTec && (
                <SeccionDetalleProducto
                  titulo="Especificaciones técnicas"
                  contenido={producto.especificacionesTec}
                  preformateado={true}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
