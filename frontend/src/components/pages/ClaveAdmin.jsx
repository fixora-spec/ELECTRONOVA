import { startTransition, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import api from '../../services/api';
import './ClaveAdmin.css';

function CampoClave({ nombre, etiqueta, ayuda, error }) {
  const [visible, setVisible] = useState(false);
  const id = 'clave-admin-' + nombre;
  return (
    <div className="ca-campo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="ca-entrada">
        <input id={id} name={nombre} type={visible ? 'text' : 'password'} required
          autoComplete={nombre === 'actual' ? 'current-password' : 'new-password'}
          autoCapitalize="none" spellCheck={false}
          aria-invalid={error || undefined}
          aria-describedby={error ? 'ca-error' : ayuda ? id + '-ayuda' : undefined} />
        <button type="button" aria-controls={id}
          aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + etiqueta.toLowerCase()}
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
      {ayuda && <p id={id + '-ayuda'}>{ayuda}</p>}
    </div>
  );
}

export default function ClaveAdmin() {
  const navigate = useNavigate();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  async function guardar(evento) {
    evento.preventDefault();
    if (guardando) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const actual = datos.get('actual');
    const nueva = datos.get('nueva');
    const confirmar = datos.get('confirmar');
    function mostrarError(campo, mensaje) {
      setError({ campo, mensaje });
      formulario.elements.namedItem(campo).focus();
    }
    if (!actual) return mostrarError('actual', 'Escribe tu contraseña actual.');
    if (nueva.length < 12 || nueva.length > 30 || !/\p{L}/u.test(nueva) || !/[0-9]/.test(nueva)) {
      return mostrarError('nueva', 'Usa de 12 a 30 caracteres con al menos una letra y un número.');
    }
    if (nueva !== nueva.trim()) return mostrarError('nueva', 'Quita los espacios al inicio o al final.');
    if (nueva === actual) return mostrarError('nueva', 'Elige una contraseña distinta de la actual.');
    if (confirmar !== nueva) return mostrarError('confirmar', 'Las contraseñas no coinciden. Revisa la confirmación.');

    setError(null);
    setGuardando(true);
    try {
      await api.post('/auth/admin/contrasena', { actual, nueva, confirmar }, {
        headers: { 'X-Electronova': 'admin' }, timeout: 20000,
      });
    } catch (err) {
      setGuardando(false);
      const mensaje = err.response?.data?.message;
      setError({ mensaje: mensaje || 'No pudimos confirmar el cambio. Revisa tu conexión e inténtalo de nuevo.' });
      return;
    }
    formulario.reset();
    // El servidor ya invalidó las sesiones. Limpiar la cuenta sin otra petición de cierre.
    startTransition(() => {
      window.dispatchEvent(new Event('electronova:sesion-cerrada'));
      navigate('/login', { replace: true, state: { claveAdminActualizada: true } });
    });
  }

  return (
    <section className="clave-admin" aria-labelledby="ca-titulo">
      <h1 id="ca-titulo">Cambiar contraseña</h1>
      <p>Al guardar, se cerrará la sesión de administrador en todos tus dispositivos.</p>
      <form onSubmit={guardar} onInput={() => setError(null)} aria-busy={guardando} noValidate>
        <fieldset disabled={guardando}>
          <CampoClave nombre="actual" etiqueta="Contraseña actual" error={error?.campo === 'actual'}
            ayuda="Si es tu primer cambio, usa la contraseña temporal con la que ingresaste." />
          <CampoClave nombre="nueva" etiqueta="Nueva contraseña" error={error?.campo === 'nueva'}
            ayuda="Usa de 12 a 30 caracteres con al menos una letra y un número. Puedes incluir símbolos. Evita los espacios al inicio y al final." />
          <CampoClave nombre="confirmar" etiqueta="Confirmación de contraseña" error={error?.campo === 'confirmar'} />
          {error && <p id="ca-error" role="alert">{error.mensaje}</p>}
          <div className="ca-acciones">
            <button type="submit"><ShieldCheck size={19} aria-hidden="true" />
              {guardando ? 'Guardando…' : 'Guardar contraseña'}</button>
            <button type="button" onClick={() => navigate('/admin/dashboard')}>Cancelar</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
