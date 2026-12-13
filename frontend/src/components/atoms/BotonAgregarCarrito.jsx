import { useEffect, useRef, useState } from 'react';
import { ShoppingCart, Check } from 'lucide-react';
import { useCarrito } from '../../hooks/useCarrito';
import { useAuth } from '../../hooks/useAuth';
import ModalAccesoCliente from '../organisms/ModalAccesoCliente';
import './BotonAgregarCarrito.css';

export default function BotonAgregarCarrito({ producto }) {
  const { agregar, items } = useCarrito();
  const { isAuthenticated, isCliente, verificandoSesion } = useAuth();
  const [agregado, setAgregado] = useState(false);
  const [pedirAcceso, setPedirAcceso] = useState(false);
  const temporizador = useRef(null);
  const id = producto._id || producto.idProducto;
  const cantidad = items.find((item) => item.idProducto === id)?.cantidad || 0;
  const agotado = producto.estado === false || producto.estado === 'Agotado';
  let motivo = '';

  if (agotado) motivo = 'Agotado';
  else if (!id) motivo = 'No disponible';
  else if (cantidad >= 99) motivo = 'Máximo 99 unidades';
  else if (!cantidad && items.length >= 50) motivo = 'Carrito lleno';

  const etiqueta = motivo || 'Agregar al carrito';
  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  function agregarProducto() {
    if (!isAuthenticated) {
      setPedirAcceso(true);
      return;
    }
    if (!isCliente || !agregar(producto)) return;
    setAgregado(true);
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setAgregado(false), 1600);
  }

  if (isAuthenticated && !isCliente) return null;
  const mostrarConfirmacion = agregado && !motivo;
  const Icono = mostrarConfirmacion ? Check : ShoppingCart;

  return (
    <>
      <button
        type="button"
        className="producto-agregar-carrito"
        onClick={agregarProducto}
        disabled={Boolean(motivo) || verificandoSesion}
        aria-label={`${etiqueta}: ${producto.nombre}`}
        aria-haspopup={!isAuthenticated ? 'dialog' : undefined}
      >
        <Icono size={17} aria-hidden="true" />
        <span aria-live="polite" aria-atomic="true">
          {mostrarConfirmacion ? `Agregado (${cantidad})` : motivo || <>Agregar<span className="producto-al-carrito"> al carrito</span></>}
        </span>
      </button>
      {pedirAcceso && !isAuthenticated && (
        <ModalAccesoCliente ruta="/carrito" producto={producto} onClose={() => setPedirAcceso(false)} />
      )}
    </>
  );
}
