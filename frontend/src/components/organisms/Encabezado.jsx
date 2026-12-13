import { useEffect, useRef, useState } from 'react';
import { 
  User, 
  Menu, 
  X,
  Home,
  Package,
  Building2,
  Mail,
  LogOut,
  Shield,
  ClipboardList,
  ShoppingCart
} from 'lucide-react';

import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useCarrito } from '../../hooks/useCarrito';
import { useAuth } from '../../hooks/useAuth';
import { useAvisosMensajes } from '../../hooks/useAvisosMensajes';
import { useAvisosPedidos } from '../../hooks/useAvisosPedidos';
import { InsigniaPedidos, ResumenAvisos } from '../atoms/InsigniaPedidos';
import { perfilService } from '../../services/perfil.service';
import PerfilCliente from './PerfilCliente';
import BotonWhatsApp from '../atoms/BotonWhatsApp';
import logoImg from '../../assets/logo.png';
import './Encabezado.css';

const Encabezado = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const abrirMenu = useRef(null);
  const cerrarMenu = useRef(null);
  const { isAuthenticated, isAdmin, isCliente, user, logout, actualizarPerfil } = useAuth();
  const avisos = useAvisosPedidos();
  const { pathname } = useLocation();
  const { pendientes: respuestas } = useAvisosMensajes(isCliente ? user : null);
  const faltaFoto = user?.foto === undefined;
  const [verPerfil, setVerPerfil] = useState(false);
  const faltas = isCliente ? avisos.faltas || 0 : 0;
  const { cantidadTotal } = useCarrito();
  const navigate = useNavigate();

  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  const closeMenu = () => {
    setIsMenuOpen(false);
  };

  useEffect(() => {
    if (!isMenuOpen) return;
    cerrarMenu.current?.focus();
    const escritorio = window.matchMedia('(min-width: 993px)');
    function cerrarConTecla(evento) {
      if (evento.key === 'Escape') {
        setIsMenuOpen(false);
        abrirMenu.current?.focus();
      }
    }
    function ajustar() {
      if (escritorio.matches) setIsMenuOpen(false);
    }
    window.addEventListener('keydown', cerrarConTecla);
    escritorio.addEventListener('change', ajustar);
    return () => {
      window.removeEventListener('keydown', cerrarConTecla);
      escritorio.removeEventListener('change', ajustar);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isCliente || !faltaFoto || verPerfil) return;
    const control = new AbortController();
    // La cabecera usa la foto sin dar por visto el aviso de cuenta.
    perfilService.obtener(control.signal).then(datos => {
      if (!control.signal.aborted) actualizarPerfil(datos);
    }).catch(() => { /* Si la foto no se pudo consultar, mostrar la inicial. */ });
    return () => control.abort();
  }, [isCliente, faltaFoto, verPerfil, actualizarPerfil]);

  useEffect(() => {
    if (!isCliente) return;
    function abrir() {
      setIsMenuOpen(false);
      setVerPerfil(true);
    }
    window.addEventListener('electronova:abrir-perfil', abrir);
    return () => window.removeEventListener('electronova:abrir-perfil', abrir);
  }, [isCliente]);

  function abrirPerfil() {
    if (isMenuOpen) abrirMenu.current?.focus();
    closeMenu();
    setVerPerfil(true);
  }

  const handleLogout = async () => {
    await logout();
    closeMenu();
    navigate('/login');
  };

  const nombreUsuario = [user?.nombres, user?.apellidos].filter(Boolean).join(' ') || user?.correo || 'Usuario';
  const primerNombre = user?.nombres?.split(' ')[0] || user?.correo?.split('@')[0] || 'Usuario';
  const avatar = <span className="usuario-avatar-circulo" aria-hidden="true">
    {user?.foto ? <img src={user.foto} alt="" /> : primerNombre.charAt(0).toUpperCase()}
  </span>;
  const insignia = faltas > 0 && <span className="perfil-aviso" aria-hidden="true">{faltas}</span>;

  return (
    <>
    <header className="encabezado">
      <ResumenAvisos total={avisos.total} pagados={avisos.pagados} anulados={avisos.anulados} />
      <span id="avisos-consultas" className="avisos-lectura" role="status" aria-atomic="true">
        {respuestas > 0 && (respuestas === 1 ? 'Una consulta con respuesta sin leer' : respuestas + ' consultas con respuestas sin leer')}
      </span>
      <span id="avisos-perfil" className="avisos-lectura" role="status" aria-atomic="true">
        {faltas > 0 && (faltas === 1 ? 'Una falta de pago sin leer en Mi perfil' : faltas + ' faltas de pago sin leer en Mi perfil')}
      </span>
      <div className="encabezado-contenedor">
        <Link 
          to="/" 
          className="encabezado-logo"
          onClick={closeMenu}
        >
          <div className="logo-icono">
            <img 
              src={logoImg} 
              alt="Electronova"
            />
          </div>
          <div className="logo-texto">
            <span className="logo-electronova">
              ELECTRONOVA
            </span>
          </div>
        </Link>

        <div className="encabezado-acciones">
          <nav id="menu-principal" aria-label="Principal"
            className={`navegacion-principal ${
              isMenuOpen ? 'abierto' : ''
            }`}
          >
            <div className="menu-header-mobile">
              <div className="menu-logo">
                <img 
                  src={logoImg}
                  alt="Electronova"
                />
                <span>ELECTRONOVA</span>
              </div>

              <button 
                className="menu-close"
                ref={cerrarMenu}
                aria-label="Cerrar menú"
                onClick={closeMenu}
              >
                <X size={26}/>
              </button>
            </div>

            <NavLink 
              to="/"
              end
              onClick={closeMenu}
            >
              <Home size={20}/>
              <span>Inicio</span>
            </NavLink>

            <NavLink 
              to="/productos"
              onClick={closeMenu}
            >
              <Package size={20}/>
              <span>Productos</span>
            </NavLink>

            <NavLink 
              to="/nosotros"
              onClick={closeMenu}
            >
              <Building2 size={20}/>
              <span>Empresa</span>
            </NavLink>

            <NavLink 
              to={respuestas ? '/contacto#consultas' : '/contacto'}
              aria-describedby="avisos-consultas"
              onClick={closeMenu}
            >
              <Mail size={20}/>
              <span>Contacto</span>
              {respuestas > 0 && <span className="perfil-aviso consulta-aviso" aria-hidden="true">{respuestas > 99 ? '99+' : respuestas}</span>}
            </NavLink>

            {(isCliente || isAdmin) && (
              <NavLink to={isAdmin ? '/admin/pedidos' : '/mis-pedidos'} onClick={closeMenu}
                aria-describedby="avisos-lectura"
                className={({ isActive }) => ['enlace-pedidos', isActive && 'active', avisos.total > 0 && 'con-avisos'].filter(Boolean).join(' ')}>
                <ClipboardList size={20} aria-hidden="true" />
                <span>{isAdmin ? 'Pedidos y cobros' : 'Mis pedidos'}</span>
                <InsigniaPedidos total={avisos.total} pagados={avisos.pagados} anulados={avisos.anulados} />
              </NavLink>
            )}

            {/* Menú usuario en móvil */}
            <div className="menu-admin-mobile">
              {!isAuthenticated ? (
                <Link
                  to="/login"
                  className="btn-login-header"
                  onClick={closeMenu}
                >
                  <User size={20}/>
                  Iniciar sesión
                </Link>
              ) : isAdmin ? (
                <div className="usuario-mobile-card">
                  <div className="usuario-mobile-info">
                    <div className="usuario-avatar-circulo avatar-admin">
                      <Shield size={16}/>
                    </div>
                    <div>
                      <div className="usuario-nombre-mobile">{nombreUsuario || 'Administrador'}</div>
                      <span className="usuario-badge-mobile">Administrador</span>
                    </div>
                  </div>
                  <div className="usuario-mobile-botones">
                    <Link
                      to="/admin/dashboard"
                      className="btn-panel-mobile"
                      onClick={closeMenu}
                    >
                      Panel Admin
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="btn-salir-mobile"
                    >
                      <LogOut size={16} /> Salir
                    </button>
                  </div>
                </div>
              ) : (
                <div className="usuario-mobile-card">
                  <button type="button" className="perfil-abrir-movil" onClick={abrirPerfil}
                    aria-haspopup="dialog" aria-label={'Mi perfil de ' + nombreUsuario} aria-describedby="avisos-perfil">
                    {avatar}
                    <span className="perfil-datos-movil">
                      <span className="usuario-nombre-mobile">{nombreUsuario}</span>
                      <span className="perfil-enlace-movil">Mi perfil</span>
                    </span>
                    {insignia}
                  </button>
                  <button
                    onClick={handleLogout}
                    className="btn-salir-mobile"
                  >
                    <LogOut size={16} /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </nav>

          {isMenuOpen && (
            <div 
              className="menu-overlay"
              onClick={closeMenu}
            ></div>
          )}

          <div className="acciones-iconos">
            {(!isAuthenticated || isCliente) && (
              <NavLink
                to="/carrito"
                className="encabezado-carrito"
                onClick={closeMenu}
                aria-label={`Carrito, ${cantidadTotal} ${cantidadTotal === 1 ? 'artículo' : 'artículos'}`}
              >
                <ShoppingCart size={21} aria-hidden="true" />
                <span className="encabezado-carrito-texto">Carrito</span>
                {cantidadTotal > 0 && (
                  <span className="encabezado-carrito-contador" aria-hidden="true">
                    {cantidadTotal > 99 ? '99+' : cantidadTotal}
                  </span>
                )}
              </NavLink>
            )}

            {/* Menú usuario en escritorio */}
            <div className="admin-desktop">
              {!isAuthenticated ? (
                <Link
                  to="/login"
                  className="btn-login-header"
                >
                  <User size={18}/>
                  <span className="mostrar-desktop">Iniciar sesión</span>
                </Link>
              ) : isAdmin ? (
                <div className="usuario-sesion-header">
                  <Link to="/admin/dashboard" className="usuario-info-pill usuario-info-link" title="Ir al Panel de Administrador">
                    <div className="usuario-avatar-circulo avatar-admin">
                      <Shield size={14}/>
                    </div>
                    <div className="usuario-textos">
                      <span className="usuario-saludo">Admin:</span>
                      <span className="usuario-nombre">{primerNombre || 'Panel'}</span>
                    </div>
                  </Link>
                  <button
                    onClick={handleLogout}
                    title="Cerrar sesión"
                    className="btn-salir-header"
                  >
                    <LogOut size={14} className="icono-salir" />
                    <span>Salir</span>
                  </button>
                </div>
              ) : (
                <div className="perfil-acciones">
                  <button type="button" className="perfil-abrir" title="Mi perfil" onClick={abrirPerfil}
                    aria-haspopup="dialog" aria-label={'Mi perfil de ' + nombreUsuario} aria-describedby="avisos-perfil">
                    {avatar}
                    <span className="usuario-textos">
                      <span className="usuario-nombre">{primerNombre}</span>
                    </span>
                    {insignia}
                  </button>
                  <button
                    onClick={handleLogout}
                    title="Cerrar sesión"
                    className="btn-salir-header"
                  >
                    <LogOut size={14} className="icono-salir" />
                    <span>Salir</span>
                  </button>
                </div>
              )}
            </div>

            <button
              className="btn-icono mostrar-mobile"
              ref={abrirMenu}
              onClick={toggleMenu}
              aria-label="Menú"
              aria-controls="menu-principal"
              aria-describedby="avisos-lectura avisos-perfil avisos-consultas"
              aria-expanded={isMenuOpen}
            >
              {isMenuOpen ? <X size={26}/> : <Menu size={26}/>}
              {!isMenuOpen && <InsigniaPedidos total={avisos.total + faltas + respuestas} pagados={avisos.pagados}
                anulados={(avisos.anulados || 0) + faltas} />}
            </button>
          </div>
        </div>
      </div>
    </header>
    {!isMenuOpen && !/^\/contacto\/?$/i.test(pathname) && <BotonWhatsApp key={pathname} />}
    {isCliente && verPerfil && <PerfilCliente
      email={user.correo} avisos={faltas} actualizar={actualizarPerfil} cerrar={() => setVerPerfil(false)} />}
    </>
  );
};

export default Encabezado;
