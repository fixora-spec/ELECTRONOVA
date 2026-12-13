import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff, LockKeyholeOpen } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import './DesbloquearCuenta.css';

const opciones = [1, 2, 3];

function Formulario({ correo, onDesbloquear, cancelar, disabled }) {
  const { admin } = useAuth();
  const id = useId();
  const campo = useRef(null);
  const [visible, setVisible] = useState(false);
  const [oportunidades, elegir] = useState(null);
  const [confirmado, confirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const ocupado = disabled || enviando;

  useEffect(() => {
    campo.current.form.scrollIntoView({ block: 'nearest' });
  }, []);

  useEffect(() => {
    if (!visible) return;
    const ocultar = () => setVisible(false);
    document.addEventListener('visibilitychange', ocultar);
    return () => document.removeEventListener('visibilitychange', ocultar);
  }, [visible]);

  async function enviar(evento) {
    evento.preventDefault();
    if (ocupado || !confirmado || !opciones.includes(oportunidades)) return;
    const password = campo.current.value;
    campo.current.value = '';
    confirmar(false);
    setVisible(false);
    setError('');
    setEnviando(true);
    try {
      await onDesbloquear({ password, oportunidades });
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo confirmar el desbloqueo. Revisa el estado de la cuenta e inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  return <form className="dc-form" aria-label="Desbloquear cuenta" onSubmit={enviar} autoComplete="off">
    <p><strong>{correo}</strong> podrá volver a iniciar sesión. El historial de faltas se conservará.</p>
    <fieldset disabled={ocupado}>
      <legend>¿Cuántas oportunidades tendrá al volver?</legend>
      <div className="dc-opciones">
        {opciones.map(n => (
          <label key={n} className={'dc-opcion' + (oportunidades === n ? ' dc-elegida' : '')}>
            <input type="radio" name="oportunidades" required value={n} checked={oportunidades === n}
              aria-label={n === 1 ? '1 oportunidad' : n + ' oportunidades'}
              onChange={() => { elegir(n); confirmar(false); }} />
            <strong>{n}</strong>
            <span>{Math.round(n * 100 / 3)}%</span>
          </label>
        ))}
      </div>
    </fieldset>
    <div className="dc-clave" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setVisible(false);
    }}>
      <input hidden readOnly type="email" name="username" autoComplete="username" value={admin?.correo || ''} />
      <label htmlFor={id}>Contraseña de administrador</label>
      <div>
        <input ref={campo} id={id} name="password" type={visible ? 'text' : 'password'}
          autoComplete="current-password" autoCapitalize="none" spellCheck={false}
          onChange={() => setError('')} required minLength={5} maxLength={30} disabled={ocupado} />
        <button type="button" className="dc-ojo" aria-controls={id} disabled={ocupado}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          onMouseDown={e => { if (document.activeElement === campo.current) e.preventDefault(); }}
          onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
    </div>
    <label className="dc-confirmar">
      <input type="checkbox" name="confirmarDesbloqueo" required checked={confirmado}
        disabled={ocupado || !oportunidades} onChange={e => confirmar(e.target.checked)} />
      {oportunidades ? 'Confirmo el desbloqueo con ' + (oportunidades === 1 ? '1 oportunidad.' : oportunidades + ' oportunidades.')
        : 'Confirmo el desbloqueo de esta cuenta.'}
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="dc-acciones">
      <button type="submit" className="dc-enviar" disabled={ocupado || !confirmado}>
        {enviando ? 'Desbloqueando…' : 'Confirmar desbloqueo'}
      </button>
      <button type="button" onClick={cancelar} disabled={enviando}>Cancelar</button>
    </div>
  </form>;
}

// En pedidos, el panel controla la apertura para pausar el formulario de cobro.
export default function DesbloquearCuenta({ cuenta, correo, onDesbloquear, disabled, abierto, onCambio }) {
  const [activo, setActivo] = useState(false);
  const cambiar = onCambio ?? setActivo;
  if (!cuenta?.bloqueada) return null;
  return <div className="dc-cuenta">
    {(abierto ?? activo)
      ? <Formulario correo={correo} onDesbloquear={onDesbloquear} disabled={disabled} cancelar={() => cambiar(false)} />
      : <button type="button" className="dc-abrir" disabled={disabled} onClick={() => cambiar(true)}>
        <LockKeyholeOpen size={16} aria-hidden="true" /> Desbloquear cuenta
      </button>}
  </div>;
}
