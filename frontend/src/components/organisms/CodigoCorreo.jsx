import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardPaste, Clock3, Info, KeyRound, MailCheck, RefreshCw, Send, ShieldCheck, X } from 'lucide-react';
import { crearReto } from '../../services/codigoCorreo';
import './CodigoCorreo.css';

const textos = {
  registro: {
    paso: 'Nueva cuenta', titulo: 'Verifica tu correo',
    ayuda: 'Para crear tu cuenta, usa el código del correo de Electronova.',
    accion: 'Verificar y crear cuenta',
  },
  recuperacion: {
    paso: 'Recuperar contraseña', titulo: 'Confirma tu identidad',
    ayuda: 'Si el correo está registrado, recibirás un código para elegir una nueva contraseña.',
    accion: 'Verificar código',
  },
  contacto: {
    paso: 'Nueva consulta', titulo: 'Verifica tu correo',
    ayuda: 'Si el correo pertenece a una cuenta de cliente activa, recibirás un código para enviar tu consulta.',
    accion: 'Verificar y enviar',
  },
};

export default function CodigoCorreo({ tipo, reto, actualizarReto, solicitar, confirmar, cerrar }) {
  const cuadro = useRef(null);
  const entrada = useRef(null);
  const enlace = useRef(null);
  const [pin, setPin] = useState('');
  const [ahora, setAhora] = useState(Date.now);
  const [tarea, setTarea] = useState('');
  const [exito, setExito] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const { paso, titulo, ayuda, accion } = textos[tipo];
  const Icono = exito ? CheckCircle2 : tipo === 'recuperacion' ? KeyRound : MailCheck;
  const segundos = Math.max(0, Math.ceil((reto.vence - ahora) / 1000));
  const espera = Math.max(0, Math.ceil((reto.reenviar - ahora) / 1000));
  const pendiente = Boolean(tarea);
  const tiempo = Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0');

  useEffect(() => {
    const ventana = cuadro.current;
    ventana.showModal();
    entrada.current.focus();
    return () => ventana.close();
  }, []);

  useEffect(() => {
    if (exito) {
      enlace.current?.focus();
      return;
    }
    const actualizar = () => setAhora(Date.now());
    const reloj = setInterval(actualizar, 1000);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, [exito]);

  function enfocar() {
    requestAnimationFrame(() => entrada.current?.focus());
  }

  function salir(corregir = false) {
    if (pendiente) return;
    if (!exito) actualizarReto({ ...reto, reanudado: true });
    cerrar(corregir);
  }

  function escribir(texto) {
    // Conserva los ceros iniciales y permite separar grupos al pegar desde el correo.
    const limpio = texto.replace(/[\s-]/g, '');
    if (!/^\d{0,10}$/.test(limpio)) {
      setPin('');
      setAviso('');
      setError('Usa solo los 10 dígitos del código.');
      return;
    }
    setPin(limpio);
    setError('');
    setAviso('');
  }

  async function pegar() {
    setPin('');
    setAviso('');
    try {
      const texto = await navigator.clipboard.readText();
      if (/^\d{10}$/.test(texto.replace(/[\s-]/g, ''))) escribir(texto);
      else setError('Copia solo el código de 10 dígitos del correo.');
    } catch {
      setError('Selecciona el campo y usa la opción Pegar de tu dispositivo.');
    }
    enfocar();
  }

  async function reenviar() {
    if (pendiente || espera) return;
    setTarea('reenviar');
    setError('');
    setAviso('');
    try {
      actualizarReto(crearReto(reto.correo, await solicitar()));
      setAhora(Date.now());
      setAviso('Solicitud renovada. Usa el código del correo más reciente.');
      setPin('');
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo solicitar otro código. Inténtalo de nuevo.');
    } finally {
      setTarea('');
      enfocar();
    }
  }

  async function verificar(e) {
    e.preventDefault();
    if (pendiente || pin.length !== 10 || !segundos) return;
    setTarea('verificar');
    setAviso('');
    setError('');
    try {
      await confirmar({ solicitud: reto.solicitud, pin });
      if (tipo === 'contacto') setExito(true);
    } catch (err) {
      const datos = err.response?.data;
      setError(datos?.message || datos?.issues?.[0]?.message || 'No se pudo verificar el código. Revisa tu conexión.');
      enfocar();
    } finally {
      setPin('');
      setTarea('');
    }
  }

  return (
    <dialog className="en-codigo" ref={cuadro} aria-labelledby="en-codigo-titulo"
      onCancel={e => { e.preventDefault(); salir(); }}>
      <div className="en-codigo-encabezado">
        <span className="en-codigo-sello"><Icono aria-hidden="true" /></span>
        <div>
          <span className="en-codigo-paso">{paso}</span>
          <h2 id="en-codigo-titulo">{exito ? 'Consulta enviada' : titulo}</h2>
        </div>
        <button type="button" className="en-codigo-cerrar" aria-label="Cerrar" onClick={() => salir()} disabled={pendiente}>
          <X size={19} />
        </button>
      </div>
      {exito ? (
        <div className="en-codigo-cuerpo">
          <p role="status">Tu mensaje llegó al administrador y quedó en <strong>Mis consultas</strong>. Inicia sesión con el correo verificado para leer la respuesta.</p>
          <Link className="en-codigo-enviar" ref={enlace} to="/login" state={{ volverA: '/contacto#consultas' }}>
            Iniciar sesión y ver mis consultas <ArrowRight size={18} />
          </Link>
        </div>
      ) : (
        <form className="en-codigo-cuerpo" onSubmit={verificar} aria-busy={pendiente}>
          <div>
            <p id="en-codigo-ayuda">{reto.reanudado
              ? 'Tu solicitud sigue vigente. Usa el último código o pulsa «Reenviar código» para pedir otro.'
              : ayuda}</p>
            <div className="en-codigo-destino">
              <strong>{reto.correo}</strong>
              <button type="button" disabled={pendiente} onClick={() => salir(true)}>Corregir correo</button>
            </div>
            <p id="en-codigo-spam">
              <Info size={17} aria-hidden="true" />
              <span><strong>¿No encuentras el correo?</strong> Si no aparece en Principal, revisa <strong>Spam</strong> o <strong>Correo no deseado</strong>.</span>
            </p>
          </div>
          <div className="en-codigo-campo">
            <div className="en-codigo-etiqueta">
              <label htmlFor="co-pin">Código de 10 dígitos</label>
              <span id="co-tiempo" className={segundos < 60 ? 'en-codigo-urgente' : ''}>
                <Clock3 size={14} aria-hidden="true" />{segundos ? 'Vence en ' + tiempo : 'Vencido'}
              </span>
            </div>
            <input ref={entrada} type="text" name="pin" id="co-pin" inputMode="numeric" autoComplete="one-time-code"
              aria-describedby="en-codigo-ayuda en-codigo-spam co-tiempo" aria-invalid={Boolean(error)} required
              pattern="[0-9]{10}" value={pin} placeholder="0000000000" spellCheck={false}
              disabled={pendiente || !segundos} onChange={e => escribir(e.target.value)} />
            {navigator.clipboard?.readText && segundos > 0 && (
              <button className="en-codigo-pegar" type="button" disabled={pendiente} onClick={pegar}>
                <ClipboardPaste size={15} aria-hidden="true" />Pegar código
              </button>
            )}
          </div>
          {(!segundos || error) && <p className="en-codigo-error" role="alert">{error || 'El código venció. Solicita uno nuevo.'}</p>}
          {aviso && segundos > 0 && <p className="en-codigo-aviso" role="status">{aviso}</p>}
          <button className="en-codigo-enviar" type="submit" disabled={pendiente || !segundos || pin.length !== 10}>
            {tipo === 'contacto' ? <Send size={18} /> : <ShieldCheck size={19} />}
            {tarea === 'verificar' ? 'Verificando…' : accion}
          </button>
          <div className="en-codigo-pie">
            <p>Nunca compartas tu código.</p>
            <button type="button" onClick={reenviar} disabled={pendiente || espera > 0}>
              <RefreshCw size={14} aria-hidden="true" />
              {tarea === 'reenviar' ? 'Solicitando…' : espera ? 'Reenviar en ' + espera + ' s' : 'Reenviar código'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
