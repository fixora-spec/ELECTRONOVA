import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { destinoAdmin } from '../../context/retornoCompra';

export default function RutaPrivada() {
  const { isAuthenticated, isAdmin, verificandoSesion } = useAuth();
  const { pathname, search } = useLocation();

  if (verificandoSesion) return <p role="status">Verificando sesión…</p>;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ panel: destinoAdmin(pathname + search) }} />;
  }
  if (!isAdmin) return <Navigate to="/productos" replace />;
  return <Outlet />;
}
