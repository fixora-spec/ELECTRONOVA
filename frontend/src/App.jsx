import { lazy, Suspense, useEffect } from "react";
import { Outlet, Route, Routes, useLocation } from "react-router-dom";
import Encabezado from "./components/organisms/Encabezado";
import PieDePagina from "./components/organisms/PieDePagina";
import { PaginaInicio } from "./components/pages/PaginaInicio";
import { Productos } from "./components/pages/Productos";
import { Nosotros } from "./components/pages/Nosotros";
import { Login } from "./components/pages/Login";
import { DashboardAdmin } from "./components/pages/DashboardAdmin";
import { AdminCategorias } from "./components/pages/AdminCategorias";
import { AdminProductos } from "./components/pages/AdminProductos";
import AdminLayout from "./components/templates/AdminLayout";
import RutaPrivada from "./components/templates/RutaPrivada";
import { WhatsAppProvider } from "./context/WhatsAppContext";
import { CarritoProvider } from "./context/CarritoContext";
import AccesoCarrito from "./components/templates/AccesoCarrito";
import { MisPedidos } from "./components/pages/MisPedidos";
import { Carrito } from "./components/pages/Carrito";
import { AuthProvider } from "./context/AuthContext.jsx";
import ErrorBoundary from "./components/utilities/ErrorBoundary";

// Carga bajo demanda de los formularios, el contacto y los detalles de la tienda.
const Register = lazy(() => import("./components/pages/Register").then(modulo => ({ default: modulo.Register })));
const ForgotPassword = lazy(() => import("./components/pages/ForgotPassword").then(modulo => ({ default: modulo.ForgotPassword })));
const ResetPassword = lazy(() => import("./components/pages/ResetPassword").then(modulo => ({ default: modulo.ResetPassword })));
const Contacto = lazy(() => import("./components/pages/Contacto").then(modulo => ({ default: modulo.Contacto })));
const Pedido = lazy(() => import("./components/pages/Pedido"));
const AdminPedidos = lazy(() => import("./components/pages/AdminPedidos").then(modulo => ({ default: modulo.AdminPedidos })));
const AdminMensajes = lazy(() => import("./components/pages/AdminMensajes"));
const ClaveAdmin = lazy(() => import("./components/pages/ClaveAdmin"));
const esperaCuenta = <p role="status">Cargando formulario…</p>;
const esperaPedido = <p role="status">Cargando el pedido…</p>;

// Restablecer el scroll al inicio en cada cambio de ruta
const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: "instant",
    });
  }, [pathname]);

  return null;
};

// Plantilla pública
const PublicLayout = () => (
  <WhatsAppProvider>
    <CarritoProvider>
      <Encabezado />
      <Outlet />
      <PieDePagina />
    </CarritoProvider>
  </WhatsAppProvider>
);

// Enrutador principal
function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ScrollToTop />
        <Routes>
          {/* Rutas públicas */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<PaginaInicio />} />
            <Route path="/productos" element={<Productos />} />
            <Route path="/carrito" element={<AccesoCarrito><Carrito /></AccesoCarrito>} />
            <Route path="/pedido/:codigo" element={<AccesoCarrito><Suspense fallback={esperaPedido}><Pedido /></Suspense></AccesoCarrito>} />
            <Route path="/mis-pedidos" element={<AccesoCarrito><MisPedidos /></AccesoCarrito>} />
            <Route path="/nosotros" element={<Nosotros />} />
            <Route path="/contacto" element={<Suspense fallback={<p role="status">Cargando contacto…</p>}><Contacto /></Suspense>} />
            <Route path="/login" element={<Login />} />
            <Route path="/registro" element={<Suspense fallback={esperaCuenta}><Register /></Suspense>} />
            <Route path="/register" element={<Suspense fallback={esperaCuenta}><Register /></Suspense>} />
            <Route path="/forgot-password" element={<Suspense fallback={esperaCuenta}><ForgotPassword /></Suspense>} />
            <Route path="/reset-password" element={<Suspense fallback={esperaCuenta}><ResetPassword /></Suspense>} />
          </Route>

          {/* Rutas de administración */}
          <Route element={<RutaPrivada />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin/dashboard" element={<DashboardAdmin />} />
              <Route path="/admin/categorias" element={<AdminCategorias />} />
              <Route path="/admin/pedidos" element={<Suspense fallback={esperaPedido}><AdminPedidos /></Suspense>} />
              <Route path="/admin/mensajes" element={<Suspense fallback={<p role="status">Cargando mensajes…</p>}><AdminMensajes /></Suspense>} />
              <Route path="/admin/productos" element={<AdminProductos />} />
              <Route path="/admin/contrasena" element={<Suspense fallback={esperaCuenta}><ClaveAdmin /></Suspense>} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
