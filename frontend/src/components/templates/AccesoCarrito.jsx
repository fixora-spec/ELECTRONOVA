import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useCarrito } from '../../hooks/useCarrito';
import { descartarIntento, destinoCliente, productoPendiente } from '../../context/retornoCompra';
import { productosService } from '../../services/productos.service';
import ModalAccesoCliente from '../organisms/ModalAccesoCliente';

function CompraAutorizada({ cliente, children }) {
  const { agregar } = useCarrito();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const intento = pathname === '/carrito' ? state?.agregarTrasAcceso : null;

  useEffect(() => {
    if (!intento) return;
    let vigente = true;
    // Solicita el precio y la disponibilidad actuales. Cancelar la primera ejecución
    // en StrictMode también evita una segunda petición y una segunda unidad.
    const timer = setTimeout(async () => {
      const id = productoPendiente(intento, cliente);
      try {
        if (!id) return;
        const producto = await productosService.getById(id);
        if (!vigente || productoPendiente(intento, cliente) !== id) return;
        if ((producto?._id || producto?.idProducto) !== id || !agregar(producto)) {
          setError('No se pudo añadir el producto. Revisa la disponibilidad o el límite de unidades.');
        }
      } catch {
        if (vigente) setError('No pudimos recuperar el producto. Vuelve al catálogo para añadirlo de nuevo.');
      } finally {
        if (vigente) {
          if (id && productoPendiente(intento, cliente) === id) descartarIntento();
          navigate('/carrito', { replace: true, state: null });
        }
      }
    }, 0);
    return () => {
      vigente = false;
      clearTimeout(timer);
    };
  }, [intento, cliente, agregar, navigate]);

  if (intento) return <main className="acceso-cliente-fondo" role="status">Preparando tu carrito…</main>;
  return <>
    {error && pathname === '/carrito' && <p role="alert" className="acceso-cliente-fallo">{error}</p>}
    {children}
  </>;
}

export default function AccesoCarrito({ children }) {
  const { user, verificandoSesion, isAuthenticated, isCliente, isAdmin } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  if (verificandoSesion) return <main className="acceso-cliente-fondo" role="status">Verificando sesión…</main>;
  if (!isAuthenticated) {
    return (
      <main className="acceso-cliente-fondo">
        <ModalAccesoCliente ruta={destinoCliente(pathname)} onClose={() => navigate('/productos', { replace: true })} />
      </main>
    );
  }
  if (!isCliente) return <Navigate to={isAdmin ? '/admin/dashboard' : '/productos'} replace />;
  return <CompraAutorizada cliente={user._id || user.id}>{children}</CompraAutorizada>;
}
