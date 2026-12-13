import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, CircleCheck, Mail, Send } from 'lucide-react';
import { authService } from '../../services/auth.service';
import { crearReto } from '../../services/codigoCorreo';
import CodigoCorreo from '../organisms/CodigoCorreo';
import { NuevaClave } from './ResetPassword';
import logoImg from '../../assets/logo.png';
import './Login.css';
import './Recuperar.css';

export function ForgotPassword() {
  const { state } = useLocation();
  const entrada = useRef(null);
  const titulo = useRef(null);
  const [correo, setCorreo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [reto, setReto] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [acceso, setAcceso] = useState(null);
  const [exito, setExito] = useState(false);

  useEffect(() => {
    if (acceso || exito) titulo.current.focus();
  }, [acceso, exito]);

  async function solicitar(evento) {
    evento?.preventDefault();
    if (enviando || abierto) return;
    const destino = correo.trim().toLowerCase();
    setError('');
    setEnviando(true);
    try {
      if (reto?.correo !== destino || reto.vence <= Date.now()) {
        const respuesta = await authService.forgotPassword(destino);
        setReto(crearReto(destino, respuesta));
      }
      setAbierto(true);
    } catch (err) {
      setError(err.response?.data?.message || 'No pudimos solicitar el código. Revisa tu conexión e inténtalo otra vez.');
    } finally {
      setEnviando(false);
    }
  }

  async function verificar({ solicitud, pin }) {
    const { permiso, venceEn } = await authService.verificarRecuperacion({ correo: reto.correo, solicitud, pin });
    if (!permiso || !Number.isFinite(venceEn) || venceEn <= 0) {
      throw new Error('No se pudo confirmar la solicitud.');
    }
    // La autorización temporal solo existe en memoria y se descarta al salir.
    setAcceso({ correo: reto.correo, permiso, vence: Date.now() + venceEn * 1000 });
    setAbierto(false);
    setReto(null);
  }

  function cerrar(corregir) {
    setAbierto(false);
    if (corregir) requestAnimationFrame(() => {
      entrada.current?.focus();
      entrada.current?.select();
    });
  }

  function reiniciar() {
    setAcceso(null);
    solicitar();
  }

  function terminar() {
    setAcceso(null);
    setCorreo('');
    setExito(true);
  }

  return (
    <main className="recuperar" aria-labelledby="recuperar-titulo">
      <section className="recuperar-tarjeta">
        <div className="recuperar-marca">
          <img src={logoImg} alt="" width="34" height="34" /> ELECTRONOVA
        </div>
        {exito && <CircleCheck className="recuperar-listo" size={48} aria-hidden="true" />}
        <h1 id="recuperar-titulo" tabIndex={-1} ref={titulo}>
          {exito ? 'Contraseña actualizada' : acceso ? 'Crea tu nueva contraseña' : 'Recupera tu contraseña'}
        </h1>
        {exito ? (
          <>
            <p role="status">Ya puedes volver a entrar a tu cuenta con tu nueva contraseña.</p>
            <Link to="/login" state={state} replace className="recuperar-boton">Iniciar sesión</Link>
          </>
        ) : (
          <>
            {acceso ? (
              <NuevaClave acceso={acceso} terminar={terminar} reiniciar={reiniciar} />
            ) : (
              <>
                <p>Ingresa el correo de tu cuenta. Si está registrado, recibirás un código de 10 dígitos para confirmar tu identidad.</p>
                <form onSubmit={solicitar} className="form-login-split" aria-busy={enviando}>
                  <div className="input-group-split">
                    <label htmlFor="recuperar-correo">Correo electrónico</label>
                    <div className="input-wrapper">
                      <Mail size={18} className="input-icon-left" aria-hidden="true" />
                      <input id="recuperar-correo" ref={entrada} type="email" autoComplete="email"
                        value={correo} onChange={e => { setCorreo(e.target.value); setError(''); }}
                        placeholder="tu@correo.com" maxLength={150} required readOnly={enviando} />
                    </div>
                  </div>
                  {error && <p className="recuperar-error" role="alert">{error}</p>}
                  <button type="submit" className="recuperar-boton" disabled={enviando}>
                    <Send size={17} aria-hidden="true" /> {enviando ? 'Solicitando código…' : reto?.correo === correo.trim().toLowerCase() ? 'Continuar verificación' : 'Enviar código'}
                  </button>
                </form>
              </>
            )}
            <Link to="/login" state={state} className="recuperar-volver">
              <ArrowLeft size={16} aria-hidden="true" /> Volver al inicio de sesión
            </Link>
          </>
        )}
      </section>
      {abierto && <CodigoCorreo tipo="recuperacion" reto={reto} actualizarReto={setReto}
        solicitar={() => authService.forgotPassword(reto.correo)} confirmar={verificar} cerrar={cerrar} />}
    </main>
  );
}
