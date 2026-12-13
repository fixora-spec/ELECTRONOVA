// Registro de usuarios
import { useRef, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { continuarCompra, descartarIntento } from '../../context/retornoCompra';
import { useAuth } from '../../hooks/useAuth';
import { Lock, Mail, User, Eye, EyeOff, QrCode, Zap, Package, CheckCircle2 } from 'lucide-react';
import { authService } from '../../services/auth.service';
import { crearReto } from '../../services/codigoCorreo';
import CodigoCorreo from '../organisms/CodigoCorreo';
import logoImg from '../../assets/logo.png';
import './Login.css';

function Register() {
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [correo, setCorreo] = useState('');
  const [contraseña, setContraseña] = useState('');
  const [confirmarContraseña, setConfirmarContraseña] = useState('');
  const [mostrarPass, setMostrarPass] = useState(false);
  const [mostrarConfirmPass, setMostrarConfirmPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [reto, setReto] = useState(null);
  const [datos, setDatos] = useState(null);
  const campoCorreo = useRef(null);

  const navigate = useNavigate();
  const { state } = useLocation();
  const { register, verificandoSesion } = useAuth();

  // Formato y validaciones
  const capitalizarPalabras = (texto) => {
    return texto
      .replace(/^\s+/, '')
      .replace(/\s{2,}/g, ' ')
      .replace(
        /(^|\s)([a-záéíóúñüA-ZÁÉÍÓÚÑÜ])([a-záéíóúñüA-ZÁÉÍÓÚÑÜ]*)/g,
        (_, espacio, primera, resto) => `${espacio}${primera.toUpperCase()}${resto.toLowerCase()}`
      );
  };

  const correoLimpio = correo.trim().toLowerCase();
  const formatoCorreoValido = /^[^\s@]{2,}@[^\s@]+\.[a-zA-Z]{2,}$/.test(correoLimpio);
  const esCorreoTemporal = /@(olipii\.com|mailinator\.com|tempmail\.com|temp-mail\.org|10minutemail\.com|yopmail\.com|guerrillamail\.com|trashmail\.com)$/i.test(correoLimpio);
  const correoValido = formatoCorreoValido && !esCorreoTemporal;
  const tieneMinLongitud = contraseña.length >= 6 && contraseña.length <= 30;
  const tieneLetra = /[a-zA-Z]/.test(contraseña);
  const tieneNumero = /[0-9]/.test(contraseña);
  const soloAlfanumerica = /^[a-zA-Z0-9]+$/.test(contraseña);
  const contraseñasCoinciden = confirmarContraseña.length > 0 && contraseña === confirmarContraseña;

  // Envío de registro
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (nombres.trim().length < 2 || apellidos.trim().length < 2) {
      setError('Los nombres y apellidos deben tener al menos 2 caracteres.');
      return;
    }

    if (!correoValido) {
      if (!formatoCorreoValido) {
        setError('Ingresa un correo electrónico válido (ejemplo: usuario@gmail.com).');
      } else if (esCorreoTemporal) {
        setError('No se permiten correos temporales o desechables. Ingresa un correo real.');
      } else {
        setError('El correo electrónico no es válido.');
      }
      return;
    }

    if (contraseña.length < 6 || contraseña.length > 30) {
      setError('La contraseña debe tener entre 6 y 30 caracteres.');
      return;
    }

    if (!soloAlfanumerica) {
      setError('La contraseña debe ser alfanumérica (solo letras y números, sin espacios ni símbolos).');
      return;
    }

    if (!tieneLetra || !tieneNumero) {
      setError('La contraseña debe contener letras y al menos un número.');
      return;
    }

    if (contraseña !== confirmarContraseña) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    if (loading || datos || verificandoSesion) return;
    const formulario = {
      nombres: capitalizarPalabras(nombres).trim(),
      apellidos: capitalizarPalabras(apellidos).trim(),
      correo: correoLimpio, contraseña, confirmarContraseña,
    };

    setLoading(true);
    try {
      if (!reto || reto.vence <= Date.now()) {
        const respuesta = await authService.solicitarRegistro(formulario);
        setReto(crearReto(formulario.correo, respuesta));
      }
      setMostrarPass(false);
      setMostrarConfirmPass(false);
      setDatos(formulario);
    } catch (err) {
      const respuesta = err.response?.data;
      setError(respuesta?.message || respuesta?.issues?.[0]?.message || 'No pudimos solicitar el código. Vuelve a intentarlo.');
    } finally {
      setLoading(false);
    }
  };

  function cerrarCodigo(corregir) {
    setDatos(null);
    if (corregir) requestAnimationFrame(() => {
      campoCorreo.current?.focus();
      campoCorreo.current?.select();
    });
  }

  async function confirmarCodigo({ solicitud, pin }) {
    const resultado = await register({ ...datos, solicitud, pin });
    continuarCompra(navigate, state, resultado.user);
  }

  return (
    <div className="login-pagina-split">
      {/* Panel informativo */}
      <div className="login-panel-izquierdo">
        <div className="panel-izq-contenido">
          <h1>Únete a <br /><span className="text-yellow">ELECTRONOVA</span></h1>
          <p className="subtitulo-panel">
            Crea tu cuenta para agregar productos al carrito y seguir tus pedidos.
          </p>

          <div className="divisor-amarillo"></div>

          <div className="caracteristicas-lista">
            <div className="caracteristica-item">
              <div className="icono-circulo"><Zap size={20} /></div>
              <div>
                <h4>Materiales eléctricos</h4>
                <p>Compara focos, interruptores, tomacorrientes y cables.</p>
              </div>
            </div>

            <div className="caracteristica-item">
              <div className="icono-circulo"><QrCode size={20} /></div>
              <div>
                <h4>Pago con Yape</h4>
                <p>Escanea o descarga el QR de tu pedido y reporta la operación.</p>
              </div>
            </div>

            <div className="caracteristica-item">
              <div className="icono-circulo"><Package size={20} /></div>
              <div>
                <h4>Seguimiento de pedidos</h4>
                <p>Revisa el estado de tu compra y encuentra tus boletas en Mis pedidos.</p>
              </div>
            </div>
          </div>

          <div className="slogan-inferior">
            <span className="slogan-cursiva">Soluciones eléctricas<br />para un mejor futuro</span>
          </div>
        </div>
      </div>

      {/* Formulario de registro */}
      <div className="login-panel-derecho">
        <div className="login-caja-blanca register-card-pro">
          <div className="register-card-accent"></div>

          <div className="login-header-form register-header-pro">
            <div className="register-brand-badge">
              <img src={logoImg} alt="" width="36" height="36" />
              <span className="brand-text">ELECTRONOVA</span>
            </div>
            <span className="register-pill-subtitle">Registro de Cliente</span>

            <h2>Crear cuenta nueva</h2>
            <p className="register-header-desc">
              {state?.intento ? 'Al crear tu cuenta, añadiremos el producto a tu carrito.' : 'Completa tus datos para empezar a comprar.'}
            </p>
          </div>

          {/* El código se vincula a los datos exactos del formulario. */}
          <form onSubmit={handleSubmit} onChange={() => { setReto(null); setError(''); }}
            className="form-login-split register-form-pro">
            <div className="register-row-grid">
              <div className="input-group-split">
                <label className="register-label" htmlFor="registro-nombres">Nombres <span className="req-dot">*</span></label>
                <div className="input-wrapper">
                  <User size={17} className="input-icon-left" />
                  <input
                    type="text"
                    id="registro-nombres" maxLength={50} autoComplete="given-name"
                    placeholder="Nombres"
                    value={nombres}
                    onChange={(e) => setNombres(capitalizarPalabras(e.target.value))}
                    onBlur={() => setNombres((prev) => capitalizarPalabras(prev).trim())}
                    disabled={loading} required
                  />
                </div>
              </div>

              <div className="input-group-split">
                <label className="register-label" htmlFor="registro-apellidos">Apellidos <span className="req-dot">*</span></label>
                <div className="input-wrapper">
                  <User size={17} className="input-icon-left" />
                  <input
                    type="text"
                    id="registro-apellidos" maxLength={50} autoComplete="family-name"
                    placeholder="Apellidos"
                    value={apellidos}
                    onChange={(e) => setApellidos(capitalizarPalabras(e.target.value))}
                    onBlur={() => setApellidos((prev) => capitalizarPalabras(prev).trim())}
                    disabled={loading} required
                  />
                </div>
              </div>
            </div>

            <div className="input-group-split">
              <label className="register-label" htmlFor="registro-correo">Correo electrónico <span className="req-dot">*</span></label>
              <div className="input-wrapper">
                <Mail size={17} className="input-icon-left" />
                <input
                  type="email"
                  id="registro-correo" ref={campoCorreo} maxLength={150} autoComplete="email"
                  placeholder="Correo electrónico"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  disabled={loading} required
                />
              </div>
            </div>

            <div className="register-row-grid">
              <div className="input-group-split">
                <label className="register-label" htmlFor="registro-clave">Contraseña <span className="req-dot">*</span></label>
                <div className="input-wrapper">
                  <Lock size={17} className="input-icon-left" />
                  <input
                    type={mostrarPass ? 'text' : 'password'}
                    id="registro-clave" autoComplete="new-password"
                    placeholder="Contraseña"
                    value={contraseña}
                    onChange={(e) => setContraseña(e.target.value)}
                    disabled={loading} required
                  />
                  <button
                    type="button"
                    className="btn-ver-pass"
                    onClick={() => setMostrarPass(!mostrarPass)}
                    aria-label={mostrarPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {mostrarPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="input-group-split">
                <label className="register-label" htmlFor="registro-confirmar-clave">Confirmar contraseña <span className="req-dot">*</span></label>
                <div className="input-wrapper">
                  <Lock size={17} className="input-icon-left" />
                  <input
                    type={mostrarConfirmPass ? 'text' : 'password'}
                    id="registro-confirmar-clave" autoComplete="new-password"
                    placeholder="Confirmar contraseña"
                    value={confirmarContraseña}
                    onChange={(e) => setConfirmarContraseña(e.target.value)}
                    disabled={loading} required
                  />
                  <button
                    type="button"
                    className="btn-ver-pass"
                    onClick={() => setMostrarConfirmPass(!mostrarConfirmPass)}
                    aria-label={mostrarConfirmPass ? 'Ocultar confirmación de contraseña' : 'Mostrar confirmación de contraseña'}
                  >
                    {mostrarConfirmPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="password-criteria-box">
              <div className={`criteria-item ${tieneMinLongitud ? 'valid' : ''}`}>
                <CheckCircle2 size={14} />
                <span>Mín. 6 caracteres</span>
              </div>
              <div className={`criteria-item ${tieneLetra && tieneNumero && soloAlfanumerica ? 'valid' : contraseña.length > 0 && !soloAlfanumerica ? 'invalid' : ''}`}>
                <CheckCircle2 size={14} />
                <span>Letras y números</span>
              </div>
              <div className={`criteria-item ${confirmarContraseña.length === 0 ? '' : contraseñasCoinciden ? 'valid' : 'invalid'}`}>
                <CheckCircle2 size={14} />
                <span>
                  {confirmarContraseña.length === 0
                    ? 'Confirmación igual'
                    : contraseñasCoinciden
                      ? 'Contraseñas coinciden'
                      : 'No coinciden'}
                </span>
              </div>
            </div>

            <p className="register-pista">
              Te enviaremos un código de 10 dígitos para verificar tu correo.{' '}
              Consulta la <a href="/privacidad.html" target="_blank" rel="noopener noreferrer">política de privacidad</a>{' '}
              y las <a href="/condiciones.html" target="_blank" rel="noopener noreferrer">condiciones de uso</a>.
            </p>
            {error && <div className="login-error-msg" role="alert">{error}</div>}
            <button type="submit" className="btn-ingresar-split btn-register-pro" disabled={loading || verificandoSesion}>
              {loading ? 'Solicitando código…' : 'Crear Cuenta'}
            </button>

            <div className="register-login-redirect">
              ¿Ya tienes una cuenta?{' '}
              <Link to="/login" state={state}>
                Inicia sesión aquí
              </Link>
            </div>

            <div className="register-guest-divider">
              <Link to="/productos" className="register-guest-link" onClick={descartarIntento}>
                Continuar como invitado
              </Link>
            </div>
          </form>
        </div>
      </div>
      {datos && (
        <CodigoCorreo tipo="registro" reto={reto} actualizarReto={setReto} cerrar={cerrarCodigo}
          solicitar={() => authService.solicitarRegistro(datos)}
          confirmar={confirmarCodigo}
        />
      )}
    </div>
  );
}

export { Register };
