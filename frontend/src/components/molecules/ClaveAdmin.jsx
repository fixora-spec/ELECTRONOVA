import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import './ClaveAdmin.css';

export default function ClaveAdmin({ disabled = false }) {
  const { admin } = useAuth();
  const id = useId();
  const campo = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const formulario = campo.current.form;
    const ocultar = () => setVisible(false);
    formulario.addEventListener('submit', ocultar);
    document.addEventListener('visibilitychange', ocultar);
    return () => {
      formulario.removeEventListener('submit', ocultar);
      document.removeEventListener('visibilitychange', ocultar);
    };
  }, [visible]);

  return (
    <div className="ap-clave" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setVisible(false);
    }}>
      {/* El gestor de contraseñas puede reconocer la cuenta sin rellenar la operación. */}
      <input hidden readOnly type="email" name="username" autoComplete="username" value={admin?.correo || ''} />
      <label htmlFor={id}>Contraseña de administrador</label>
      <div className="ap-clave-control">
        <input id={id} ref={campo} type={visible ? 'text' : 'password'} name="password" autoComplete="current-password"
          autoCapitalize="none" spellCheck={false} disabled={disabled} minLength={5} maxLength={30} required />
        <button type="button" className="ap-ojo" disabled={disabled} aria-controls={id}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          onMouseDown={(e) => { if (document.activeElement === campo.current) e.preventDefault(); }}
          onClick={() => setVisible((valor) => !valor)}>
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
