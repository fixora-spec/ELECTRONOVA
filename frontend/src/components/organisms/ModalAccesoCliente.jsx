import { useEffect, useId, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, LogIn, ShoppingCart, UserPlus, X } from 'lucide-react';
import { iniciarAcceso } from '../../context/retornoCompra';
import './ModalAccesoCliente.css';

export default function ModalAccesoCliente({ ruta, producto, onClose }) {
  const dialogo = useRef(null);
  const titulo = useId();
  const descripcion = useId();
  const navigate = useNavigate();
  const carrito = ruta === '/carrito';
  const Icono = carrito ? ShoppingCart : ClipboardList;

  useEffect(() => {
    const elemento = dialogo.current;
    elemento.showModal();
    return () => elemento.close();
  }, []);

  function acceder(destino) {
    const state = iniciarAcceso(ruta, producto?._id || producto?.idProducto);
    navigate(destino, { state, replace: !producto });
  }

  return (
    <dialog ref={dialogo} className="acceso-cliente" aria-labelledby={titulo} aria-describedby={descripcion}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="acceso-cliente-interior">
        <button type="button" className="acceso-cliente-cerrar" aria-label="Cerrar" onClick={onClose}>
          <X size={21} />
        </button>
        <div className="acceso-cliente-marca">
          <Icono size={27} aria-hidden="true" />
          <span>ELECTRONOVA</span>
        </div>
        <h2 id={titulo}>{producto ? 'Agrega este producto a tu carrito' : carrito ? 'Accede a tu carrito' : 'Consulta tus pedidos'}</h2>
        <p id={descripcion}>
          {producto
            ? <>Inicia sesión o crea tu cuenta de cliente para agregar <strong>{producto.nombre}</strong>.</>
            : carrito
              ? 'Inicia sesión o crea tu cuenta de cliente para guardar productos y realizar tu pedido.'
              : 'Ingresa con la cuenta de cliente que usaste al hacer tu pedido para ver el detalle y la boleta.'}
        </p>
        <button type="button" className="acceso-cliente-accion" onClick={() => acceder('/login')}>
          <LogIn size={19} aria-hidden="true" /> Iniciar sesión
        </button>
        <button type="button" className="acceso-cliente-accion acceso-cliente-registro" onClick={() => acceder('/registro')}>
          <UserPlus size={19} aria-hidden="true" /> Registrarme
        </button>
        <button type="button" className="acceso-cliente-volver" onClick={onClose}>
          <ArrowLeft size={17} aria-hidden="true" /> {producto ? 'Volver' : 'Volver al catálogo'}
        </button>
      </div>
    </dialog>
  );
}
