import { useEffect, useState } from 'react';
import { Clock, Eye, EyeOff, Lock, RotateCw, Save } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { authService } from '../../services/auth.service';

// Los enlaces de la versión anterior se sustituyen por el flujo de código.
export function ResetPassword() {
  return <Navigate to="/forgot-password" replace />;
}

function CampoClave({ id, etiqueta }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="input-group-split">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="input-wrapper">
        <Lock size={18} className="input-icon-left" aria-hidden="true" />
        <input id={id} name={id} type={visible ? 'text' : 'password'} required
          aria-describedby="recuperar-reglas" minLength={6} maxLength={30} autoComplete="new-password" />
        <button className="btn-ver-pass" type="button" onClick={() => setVisible(!visible)}
          aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + (id === 'nueva-clave' ? 'contraseña' : 'confirmación')}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

export function NuevaClave({ acceso, terminar, reiniciar }) {
  const { correo, permiso, vence } = acceso;
  const [ahora, setAhora] = useState(Date.now);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const segundos = Math.max(0, Math.ceil((vence - ahora) / 1000));
  const caducado = segundos === 0;

  useEffect(() => {
    if (caducado) return;
    const actualizar = () => setAhora(Date.now());
    const timer = setInterval(actualizar, 1000);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, [caducado]);

  async function guardar(evento) {
    evento.preventDefault();
    if (guardando) return;
    if (Date.now() >= vence) return setAhora(vence);
    const datos = new FormData(evento.currentTarget);
    const nuevaContrasena = datos.get('nueva-clave');
    if (!/^(?=.*[a-zA-Z])(?=.*[0-9])[a-zA-Z0-9]{6,30}$/.test(nuevaContrasena)) {
      return setError('Usa entre 6 y 30 caracteres con letras y números, sin espacios ni símbolos.');
    }
    if (nuevaContrasena !== datos.get('confirmar-nueva-clave')) {
      return setError('Las contraseñas no coinciden. Revisa la confirmación.');
    }
    setError('');
    setGuardando(true);
    try {
      await authService.resetPassword({ correo, permiso, nuevaContrasena });
      terminar();
    } catch (err) {
      if (err.response?.status === 410) setAhora(vence);
      else setError(err.response?.data?.message || 'No se pudo guardar la contraseña. Revisa tu conexión.');
    } finally {
      setGuardando(false);
    }
  }

  if (caducado && !guardando) return (
    <>
      <p role="alert">La verificación ya no es válida. Solicita otro código para continuar.</p>
      <button className="recuperar-boton" type="button" onClick={reiniciar}>
        <RotateCw size={17} aria-hidden="true" /> Solicitar otro código
      </button>
    </>
  );

  return (
    <>
      <p className="recuperar-tiempo" role="timer">
        <Clock size={16} aria-hidden="true" /> Tiempo restante {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
      </p>
      <form className="form-login-split" onSubmit={guardar} onInput={() => setError('')} aria-busy={guardando}>
        <input type="hidden" value={correo} name="correo" autoComplete="username" />
        <fieldset disabled={guardando} className="form-login-split">
          <legend id="recuperar-reglas">De 6 a 30 caracteres. Combina letras y números sin espacios ni símbolos.</legend>
          <CampoClave id="nueva-clave" etiqueta="Nueva contraseña" />
          <CampoClave id="confirmar-nueva-clave" etiqueta="Confirmar contraseña" />
          {error && <p className="recuperar-error" role="alert">{error}</p>}
          <button className="recuperar-boton" type="submit">
            <Save size={17} aria-hidden="true" /> {guardando ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </fieldset>
      </form>
    </>
  );
}
