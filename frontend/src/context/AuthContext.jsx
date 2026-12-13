/* eslint-disable react-refresh/only-export-components */
import { createContext, useState, useEffect, useRef, useCallback } from 'react';
import { authService } from '../services/auth.service';
import CuentaBloqueada from '../components/organisms/CuentaBloqueada';
import { descartarIntento } from './retornoCompra';

export const AuthContext = createContext();
const CAMBIO_SESION = 'electronova.cambio-sesion';

export const esRolAdmin = (rol) =>
  ['ADMIN', 'ADMINISTRATOR', 'ADMINISTRADOR'].includes(String(rol || '').toUpperCase());

function avisarPestanas() {
  // Las cookies se comparten entre pestañas. Nunca se publican tokens ni datos personales.
  try {
    localStorage.setItem(CAMBIO_SESION, String(Date.now()));
  } catch { /* Sin almacenamiento compartido, la sesión se verifica al recargar. */ }
}

function limpiarCache() {
  try {
    for (const nombre of ['token', 'refreshToken', 'user', 'admin']) sessionStorage.removeItem(nombre);
  } catch { /* El navegador puede impedir el almacenamiento. */ }
}

function cancelarCompra() {
  try { descartarIntento(); } catch { /* La falta de acceso local no debe impedir salir. */ }
}

function guardarSesion(data) {
  const user = data.user || data.newUser || data.admin || data.credentials;
  if (!(user?._id || user?.id) || !user.rol) throw new Error('No se pudo confirmar la identidad de la cuenta.');
  const admin = esRolAdmin(user.rol) ? user : null;
  // Los JWT de la web viven únicamente en cookies HttpOnly.
  limpiarCache();
  return { user, admin, token: 'cookie-session' };
}

export const AuthProvider = ({ children }) => {
  // El perfil en caché no autoriza a mostrar compras hasta verificarlo en el servidor.
  const [sesion, setSesion] = useState(null);
  const [bloqueo, setBloqueo] = useState(null);
  const [verificandoSesion, setVerificandoSesion] = useState(true);
  const version = useRef(0);

  useEffect(() => {
    const actual = ++version.current;
    function invalidar() {
      version.current++;
      limpiarCache();
      setSesion(null);
      setVerificandoSesion(false);
    }
    function bloquear(evento) {
      cancelarCompra();
      invalidar();
      setBloqueo(evento.detail);
    }
    function cambioExterno(evento) {
      if (evento.key === CAMBIO_SESION || evento.key === null) {
        cancelarCompra();
        invalidar();
        setBloqueo(null);
      }
    }
    window.addEventListener('electronova:cuenta-bloqueada', bloquear);
    window.addEventListener('storage', cambioExterno);
    window.addEventListener('electronova:sesion-cerrada', invalidar);

    async function verificar() {
      try {
        const perfil = await authService.checkSession();
        if (version.current !== actual) return;
        setSesion(guardarSesion(perfil));
      } catch (error) {
        if (version.current !== actual) return;
        if (error.response) limpiarCache();
        setSesion(null);
      } finally {
        if (version.current === actual) setVerificandoSesion(false);
      }
    }

    // StrictMode monta y desmonta el proveedor una vez antes del primer uso.
    const timer = setTimeout(verificar, 0);
    return () => {
      clearTimeout(timer);
      version.current = actual + 1;
      window.removeEventListener('electronova:cuenta-bloqueada', bloquear);
      window.removeEventListener('storage', cambioExterno);
      window.removeEventListener('electronova:sesion-cerrada', invalidar);
    };
  }, []);

  async function autenticar(accion, datos) {
    const actual = ++version.current;
    try {
      const data = await accion(datos);
      if (actual !== version.current) throw new Error('La sesión cambió. Vuelve a intentarlo.');
      if (data.issues?.length) {
        const error = new Error(data.issues[0]?.message || 'Verifica los datos de tu cuenta.');
        error.response = { data };
        throw error;
      }
      const cuenta = guardarSesion(data);
      setSesion(cuenta);
      avisarPestanas();
      return { ...data, ...cuenta };
    } finally {
      if (actual === version.current) setVerificandoSesion(false);
    }
  }

  async function logout() {
    version.current++;
    cancelarCompra();
    // En la vista de bloqueo, esperar al cierre de las cookies de sesión y
    // soporte antes de cargar de nuevo la tienda como invitado.
    const cierre = authService.logout();
    limpiarCache();
    setSesion(null);
    setVerificandoSesion(false);
    if (bloqueo) await cierre;
    else await cierre.catch(() => {});
    avisarPestanas();
  }

  async function volverComoInvitado() {
    await logout();
    window.location.replace('/');
  }

  // Solo los campos de presentación se renuevan. El rol y la sesión los establece la API.
  const actualizarPerfil = useCallback(({ correo, nombres, apellidos, foto }) => {
    setSesion(actual => {
      const usuario = actual?.user;
      if (!usuario || actual.admin || usuario.correo !== correo) return actual;
      if (usuario.nombres === nombres && usuario.apellidos === apellidos && usuario.foto === foto) return actual;
      return { ...actual, user: { ...usuario, nombres, apellidos, foto } };
    });
  }, []);

  // Al bloquearse la cuenta se desmontan todas las páginas, también los diálogos abiertos.
  if (bloqueo) {
    return <CuentaBloqueada cuenta={bloqueo.cuenta} salir={volverComoInvitado} />;
  }

  const user = sesion?.user || null;
  const admin = sesion?.admin || null;
  const isCliente = !admin && user?.rol?.toUpperCase() === 'CLIENTE';
  return (
    <AuthContext.Provider value={{
      user, admin, token: sesion?.token || null, rol: user?.rol || 'invitado',
      isAdmin: Boolean(admin), isCliente, isAuthenticated: Boolean(sesion),
      verificandoSesion, actualizarPerfil,
      login: (datos) => autenticar(authService.login, datos),
      register: (datos) => autenticar(authService.register, datos),
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
