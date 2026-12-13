// Plantilla del panel administrativo
import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useAvisosPedidos } from '../../hooks/useAvisosPedidos';
import { InsigniaPedidos, ResumenAvisos } from '../atoms/InsigniaPedidos';
import { useAvisosMensajes } from '../../hooks/useAvisosMensajes';
import { LayoutDashboard, Inbox, ClipboardList, FolderTree, PackageSearch, KeyRound, LogOut, Menu, X, Store } from 'lucide-react';
import logoImg from '../../assets/logo.png';
import './AdminLayout.css';

export default function AdminLayout() {
  const { admin, logout } = useAuth();
  const { total: avisos } = useAvisosPedidos();
  const bandeja = useAvisosMensajes(admin, true);
  const { pendientes } = bandeja;
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width: 768px)').matches);

  useEffect(() => {
    const movil = window.matchMedia('(max-width: 768px)');
    const ajustar = () => setSidebarOpen(!movil.matches);
    const cerrar = (evento) => {
      if (evento.key === 'Escape' && movil.matches) setSidebarOpen(false);
    };
    movil.addEventListener('change', ajustar);
    window.addEventListener('keydown', cerrar);
    return () => {
      movil.removeEventListener('change', ajustar);
      window.removeEventListener('keydown', cerrar);
    };
  }, []);

  function elegirPagina() {
    if (window.matchMedia('(max-width: 768px)').matches) setSidebarOpen(false);
  }

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  return (
    <div className="admin-layout">
      <ResumenAvisos total={avisos} />
      <span className="avisos-lectura" id="avisos-mensajes" role="status" aria-atomic="true">
        {pendientes > 0 && (pendientes === 1 ? 'Una consulta por responder.' : pendientes + ' consultas por responder.')}
      </span>
      {/* Barra lateral */}
      <aside id="menu-administracion" className={`admin-sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <img src={logoImg} alt="ELECTRONOVA" width="32" height="32" />
            {sidebarOpen && <span>Administración</span>}
          </div>
          <button className="btn-toggle-sidebar mobile-only" aria-label="Cerrar menú" onClick={toggleSidebar}>
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-user">
          <div className="user-avatar">{(admin?.nombres || admin?.correo || 'A').charAt(0).toUpperCase()}</div>
          {sidebarOpen && (
            <div className="user-info">
              <span className="user-name">{admin?.nombres ? `${admin.nombres} ${admin.apellidos || ''}`.trim() : (admin?.correo || 'Administrador')}</span>
              <span className="user-role">Administrador</span>
            </div>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Administración">
          <NavLink
            to="/admin/dashboard"
            aria-label="Resumen"
            title="Resumen"
            onClick={elegirPagina}
            className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
            end
          >
            <LayoutDashboard size={20} />
            {sidebarOpen && <span>Resumen</span>}
          </NavLink>

          <NavLink
            to="/admin/pedidos"
            aria-label="Pedidos y cobros"
            aria-describedby="avisos-lectura"
            title="Pedidos y cobros"
            onClick={elegirPagina}
            className={({ isActive }) => ['nav-item', isActive && 'active', avisos > 0 && 'con-avisos'].filter(Boolean).join(' ')}
          >
            <ClipboardList size={20} />
            {sidebarOpen && <span>Pedidos y cobros</span>}
            <InsigniaPedidos total={avisos} />
          </NavLink>

          <NavLink
            to="/admin/mensajes"
            aria-label="Mensajes"
            aria-describedby="avisos-mensajes"
            title="Mensajes"
            onClick={elegirPagina}
            className={({ isActive }) => ['nav-item', isActive && 'active', pendientes > 0 && 'con-avisos'].filter(Boolean).join(' ')}
          >
            <Inbox size={20} />
            {sidebarOpen && <span>Mensajes</span>}
            <InsigniaPedidos total={pendientes} />
          </NavLink>

          <NavLink
            to="/admin/categorias"
            aria-label="Categorías"
            title="Categorías"
            onClick={elegirPagina}
            className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
          >
            <FolderTree size={20} />
            {sidebarOpen && <span>Categorías</span>}
          </NavLink>

          <NavLink
            to="/admin/productos"
            aria-label="Productos"
            title="Productos"
            onClick={elegirPagina}
            className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
          >
            <PackageSearch size={20} />
            {sidebarOpen && <span>Productos</span>}
          </NavLink>

          <NavLink
            to="/admin/contrasena"
            aria-label="Cambiar contraseña"
            title="Cambiar contraseña"
            onClick={elegirPagina}
            className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
          >
            <KeyRound size={20} aria-hidden="true" />
            {sidebarOpen && <span>Cambiar contraseña</span>}
          </NavLink>
        </nav>
      </aside>

      {/* Contenido principal */}
      <main className="admin-main">
        <div className="admin-topbar">
          <button className="btn-toggle-sidebar" aria-expanded={sidebarOpen} aria-controls="menu-administracion"
            aria-describedby="avisos-lectura avisos-mensajes" aria-label="Alternar menú" onClick={toggleSidebar}>
            <Menu size={24} />
            {!sidebarOpen && <InsigniaPedidos total={avisos + pendientes} />}
          </button>
          <div className="topbar-right">
            <button className="topbar-btn btn-volver-tienda" aria-label="Ir a productos" onClick={() => navigate('/productos')}>
              <Store size={18} />
              <span>Ir a Productos</span>
            </button>
            <button className="topbar-btn btn-logout" aria-label="Cerrar sesión" onClick={handleLogout}>
              <LogOut size={18} />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>

        <div className="admin-content">
          <Outlet context={bandeja} />
        </div>
      </main>

      {sidebarOpen && <div className="sidebar-overlay" onClick={toggleSidebar}></div>}
    </div>
  );
}
