// Inicio de sesión
import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { continuarCompra, descartarIntento, destinoAdmin } from '../../context/retornoCompra';
import { esRolAdmin } from '../../context/AuthContext';
import { Lock, Mail, ShoppingCart, Folder, Package, Eye, EyeOff} from 'lucide-react';
import logoImg from '../../assets/logo.png';
import './Login.css';

function Login() {
  const [correo, setCorreo] = useState(() => localStorage.getItem('recordar_correo') || '');
  const [contraseña, setContraseña] = useState('');
  const [mostrarPass, setMostrarPass] = useState(false);
  const [recordarme, setRecordarme] = useState(() => !!localStorage.getItem('recordar_correo'));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { state } = useLocation();
  const { login, verificandoSesion } = useAuth();

  // Autenticación y redirección
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const data = await login({ correo, contraseña, recordarme });

      if (recordarme) {
        localStorage.setItem('recordar_correo', correo);
      } else {
        localStorage.removeItem('recordar_correo');
      }

      if (esRolAdmin(data.user?.rol) || data.admin) {
        descartarIntento();
        navigate(destinoAdmin(state?.panel), { replace: true });
      } else {
        continuarCompra(navigate, state, data.user);
      }
    } catch (err) {
      const issueMsg = err.response?.data?.issues?.[0]?.message;
      setError(issueMsg || err.response?.data?.message || err.message || 'Credenciales incorrectas. Verifica tus datos.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-pagina-split">
      {/* Panel informativo */}
      <div className="login-panel-izquierdo">
        <div className="panel-izq-contenido">
          <h1>Bienvenido a <br /><span className="text-yellow">ELECTRONOVA</span></h1>
          <p className="subtitulo-panel">Entra a tu cuenta para hacer pedidos y consultar tus compras.</p>

          <div className="divisor-amarillo"></div>

          <div className="caracteristicas-lista">
            <div className="caracteristica-item">
              <div className="icono-circulo"><ShoppingCart size={20} /></div>
              <div>
                <h4>Tu carrito</h4>
                <p>Revisa los productos y ajusta las cantidades antes de pedir.</p>
              </div>
            </div>

            <div className="caracteristica-item">
              <div className="icono-circulo"><Folder size={20} /></div>
              <div>
                <h4>Materiales eléctricos</h4>
                <p>Encuentra focos LED, tomacorrientes, cables y soquetes.</p>
              </div>
            </div>

            <div className="caracteristica-item">
              <div className="icono-circulo"><Package size={20} /></div>
              <div>
                <h4>Mis pedidos</h4>
                <p>Consulta el estado de tu pedido y descarga tu boleta después de la confirmación del pago.</p>
              </div>
            </div>
          </div>

          <div className="slogan-inferior">
            <span className="slogan-cursiva">Soluciones eléctricas<br />para un mejor futuro</span>
          </div>
        </div>
      </div>

      {/* Formulario de acceso */}
      <div className="login-panel-derecho">
        <div className="login-caja-blanca">
          <div className="login-header-form">
            <div className="logo-electronova-form">
              <img src={logoImg} alt="" width="36" height="36" /> ELECTRONOVA
            </div>
            <span className="logo-slogan-form">Catálogo de Productos Eléctricos</span>

            <h2>Iniciar sesión</h2>
            {state?.claveAdminActualizada && !error && (
              <p role="status" style={{ color: '#076345', lineHeight: 1.45 }}>
                Contraseña actualizada. Inicia sesión con tu nueva contraseña.
              </p>
            )}
            {state?.intento && <p className="register-header-desc">Al ingresar como cliente, añadiremos el producto a tu carrito.</p>}
          </div>

          {error && <div className="login-error-msg">{error}</div>}

          <form onSubmit={handleSubmit} className="form-login-split">
            <div className="input-group-split">
              <div className="input-wrapper">
                <Mail size={18} className="input-icon-left" />
                <input
                  type="email"
                  autoComplete="username"
                  aria-label="Correo electrónico"
                  placeholder="Correo electrónico"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="input-group-split">
              <div className="input-wrapper">
                <Lock size={18} className="input-icon-left" />
                <input
                  type={mostrarPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  aria-label="Contraseña"
                  placeholder="Contraseña"
                  value={contraseña}
                  onChange={(e) => setContraseña(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-ver-pass"
                  aria-label={mostrarPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => setMostrarPass(!mostrarPass)}
                >
                  {mostrarPass ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-options">
              <label className="checkbox-container">
                <input
                  type="checkbox"
                  checked={recordarme}
                  onChange={(e) => setRecordarme(e.target.checked)}
                />
                <span className="checkmark"></span>
                Recordarme
              </label>

              <Link to="/forgot-password" state={state} className="link-olvido">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>

            <button type="submit" className="btn-ingresar-split" disabled={loading || verificandoSesion}>
              {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '16px', fontSize: '0.9rem', color: '#666' }}>
              ¿No tienes cuenta?{' '}
              <Link to="/registro" state={state} style={{ color: 'var(--primary-blue, #0d284a)', fontWeight: '600', textDecoration: 'none' }}>
                Regístrate
              </Link>
            </div>

            <div style={{ borderTop: '1px solid #e5e7eb', marginTop: '16px', paddingTop: '16px', textAlign: 'center' }}>
              <Link
                to="/productos"
                onClick={descartarIntento}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#4b5563',
                  fontSize: '0.9rem',
                  textDecoration: 'none',
                  fontWeight: '500'
                }}
              >
                Continuar como invitado
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export { Login };
