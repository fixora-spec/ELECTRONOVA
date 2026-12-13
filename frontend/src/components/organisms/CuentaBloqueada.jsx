import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, LockKeyhole, MessageCircle, RefreshCw, Send, X } from 'lucide-react';
import { mensajesService, marcaConsulta } from '../../services/mensajes.service';
import MedidorCuenta from '../atoms/MedidorCuenta';
import FotoAdjunta from '../molecules/FotoAdjunta';
import VerFoto from '../molecules/VerFoto';
import './PerfilCliente.css';
import './SoporteBloqueo.css';

const fechaLima = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
});
const volver = () => window.location.replace('/login');
const avisoReactivada = 'El administrador restableció tu acceso. Inicia sesión para volver a la tienda. Puedes leer tus mensajes en Contacto, en la sección Mis consultas.';

function IniciarSesion() {
  return <button className="sb-principal" type="button" onClick={volver}>Volver a iniciar sesión</button>;
}

function Conversacion({ consulta, lista }) {
  return (
    <ol ref={lista} className="sb-chat" tabIndex={0} aria-label="Mensajes de la consulta" aria-live="polite">
      {consulta.conversacion.map((turno, indice) => (
        <li key={indice} className={turno.autor === 'admin' ? 'sb-respuesta' : 'sb-cliente'}>
          <div className="sb-autor">
            <strong>{turno.autor === 'admin' ? 'Administrador' : 'Tú'}</strong>
            <time dateTime={turno.fecha}>{fechaLima.format(new Date(turno.fecha))}</time>
          </div>
          <p>{turno.mensaje}</p>
          {turno.imagen && <VerFoto imagen={turno.imagen} titulo={'Imagen adjunta ' + (indice + 1)} />}
        </li>
      ))}
    </ol>
  );
}

export default function CuentaBloqueada({ cuenta, salir }) {
  const bloqueo = useRef(null);
  const soporte = useRef(null);
  const lista = useRef(null);
  const lectura = useRef(null);
  const desde = useRef();
  const enviando = useRef(false);
  const [saliendo, setSaliendo] = useState(false);
  const [errorSalida, setErrorSalida] = useState('');
  const [estado, setEstado] = useState(null);
  const [expirado, setExpirado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorLectura, setErrorLectura] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [imagen, setImagen] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const reactivada = estado?.bloqueada === false;
  const consulta = estado?.consulta;
  const pendientes = !expirado && !reactivada;
  const cerrada = consulta?.estado === 'cerrado';
  const tieneRespuesta = consulta?.estado === 'respondido';
  const sinOportunidades = !cuenta?.manual && cuenta?.restantes === 0;

  function verUltimo() {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }
  useLayoutEffect(verUltimo, [consulta?.version]);

  const expirar = useCallback(() => {
    setExpirado(true);
    setEstado(null);
    setImagen('');
    setMensaje('');
    setError('');
  }, []);

  const actualizar = useCallback(async () => {
    if (saliendo || !pendientes || document.hidden || lectura.current || enviando.current) return;
    const control = new AbortController();
    lectura.current = control;
    setCargando(true);
    try {
      const datos = await mensajesService.soporte(control.signal, desde.current);
      if (control.signal.aborted) return;
      if (!datos.sinCambios) {
        if (datos.consulta?.estado === 'cerrado' || (desde.current && !datos.consulta)) {
          setImagen('');
          setMensaje('');
          setError('');
        }
        desde.current = marcaConsulta(datos.consulta);
        setEstado(datos);
      }
      setErrorLectura(false);
    } catch (fallo) {
      if (control.signal.aborted) return;
      if (fallo.response?.status === 401) expirar();
      else setErrorLectura(true);
    } finally {
      if (lectura.current === control) {
        lectura.current = null;
        setCargando(false);
      }
    }
  }, [pendientes, expirar, saliendo]);

  useEffect(() => {
    const ventana = bloqueo.current;
    ventana.showModal();
    ventana.querySelector('h1').focus({ preventScroll: true });
    return () => ventana.close();
  }, []);

  useEffect(() => {
    if (!pendientes) return;
    const inicio = setTimeout(actualizar, 0);
    const reloj = setInterval(actualizar, 20000);
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    return () => {
      clearTimeout(inicio);
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', actualizar);
      window.removeEventListener('focus', actualizar);
      lectura.current?.abort();
      lectura.current = null;
    };
  }, [pendientes, actualizar]);

  async function volverComoInvitado() {
    if (saliendo) return;
    setSaliendo(true);
    setErrorSalida('');
    lectura.current?.abort();
    try {
      await salir();
    } catch {
      setErrorSalida('No pudimos cerrar la sesión. Comprueba tu conexión e inténtalo de nuevo.');
      setSaliendo(false);
    }
  }

  function abrirConsulta() {
    soporte.current.showModal();
    soporte.current.scrollTop = 0;
    verUltimo();
    actualizar();
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (enviando.current || procesando || !estado || !pendientes || cerrada) return;
    if (mensaje.trim().length < 10) {
      setError('Cuéntanos el problema en al menos 10 caracteres.');
      evento.currentTarget.elements.mensaje.focus();
      return;
    }
    // No dejar que una consulta anterior sobrescriba la respuesta del envío.
    lectura.current?.abort();
    lectura.current = null;
    setCargando(false);
    enviando.current = true;
    setOcupado(true);
    setError('');
    let revisar = false;
    try {
      const enviada = await mensajesService.apelar({ mensaje: mensaje.trim(), imagen, version: consulta?.version ?? 0 });
      desde.current = marcaConsulta(enviada);
      setEstado({ bloqueada: true, consulta: enviada });
      setMensaje('');
      setImagen('');
      setErrorLectura(false);
      if (soporte.current) soporte.current.scrollTop = 0;
    } catch (fallo) {
      if (fallo.response?.status === 401) expirar();
      else {
        setError(fallo.response?.data?.message || 'Revisa la conversación antes de volver a enviar el mensaje.');
        revisar = true;
      }
    } finally {
      enviando.current = false;
      setOcupado(false);
      if (revisar) actualizar();
    }
  }

  return (
    <>
      <dialog className="pc-bloqueo" ref={bloqueo} aria-labelledby="pc-bloqueo-titulo"
        aria-describedby="pc-bloqueo-detalle" onCancel={e => e.preventDefault()}>
        <button type="button" className="sb-invitado" onClick={volverComoInvitado} disabled={saliendo}>
          <ArrowLeft size={18} aria-hidden="true" />{saliendo ? 'Cerrando sesión…' : 'Volver como invitado'}
        </button>
        {errorSalida && <p className="sb-error" role="alert">{errorSalida}</p>}
        {reactivada ? <span className="pc-candado sb-activa"><CheckCircle2 aria-hidden="true" size={30} /></span> :
          sinOportunidades ? <MedidorCuenta porcentaje={0} /> :
          <span className="pc-candado"><LockKeyhole aria-hidden="true" size={28} /></span>}
        <span className="pc-marca">ELECTRONOVA</span>
        <h1 id="pc-bloqueo-titulo" tabIndex={-1}>{reactivada ? 'Tu cuenta está activa' : 'Esta cuenta fue bloqueada'}</h1>
        <p id="pc-bloqueo-detalle" role="status">
          {reactivada ? avisoReactivada
            : expirado ? 'Para proteger tus datos, vuelve a iniciar sesión antes de consultar tus mensajes.'
              : sinOportunidades ? 'Se agotaron tus oportunidades por faltas de pago.'
                : 'La tienda suspendió el acceso a esta cuenta.'}
        </p>
        {pendientes && <>
          {cuenta?.manual && cuenta.motivo && <p className="pc-motivo">{cuenta.motivo}</p>}
          {cuenta?.motivoAnulacion && <p className="pc-motivo">
            <strong>Último pedido anulado #{cuenta.ultimoPedido}</strong>
            {cuenta.motivoAnulacion}
          </p>}
          <p className={tieneRespuesta ? 'sb-novedad' : ''} role="status">
            {cerrada ? 'El administrador cerró tu consulta. Puedes revisar el historial.'
              : tieneRespuesta ? 'El administrador respondió a tu consulta.'
              : consulta ? 'Tu mensaje se envió. Estás a la espera de la respuesta del administrador.'
                : 'Si crees que hubo un error, solicita una revisión de tu cuenta.'}
          </p>
        </>}
        {!pendientes && <IniciarSesion />}
        {(pendientes || (reactivada && consulta)) && <button type="button" className={reactivada ? 'sb-secundario' : 'sb-principal'}
          aria-haspopup="dialog" disabled={saliendo} onClick={abrirConsulta}>
          <MessageCircle size={19} aria-hidden="true" />
          {tieneRespuesta || reactivada || cerrada ? 'Ver conversación' : 'Contactar con el administrador'}
        </button>}
      </dialog>

      <dialog className="pc-soporte" ref={soporte} aria-labelledby="sb-titulo"
        onCancel={e => { if (enviando.current) e.preventDefault(); }}>
        <header className="sb-encabezado">
          <h2 id="sb-titulo">Revisión de cuenta</h2>
          <button type="button" className="sb-cerrar" aria-label="Cerrar consulta"
            disabled={ocupado} onClick={() => soporte.current.close()}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="sb-cuerpo">
          {pendientes && <div className="sb-barra">
            <span role="status">{!consulta ? 'Consulta privada' : cerrada ? 'Consulta cerrada' : tieneRespuesta ? 'Respuesta recibida' : 'Enviado · En espera'}</span>
            <button type="button" disabled={cargando || ocupado} onClick={actualizar}>
              <RefreshCw size={15} aria-hidden="true" /> Actualizar
            </button>
          </div>}
          {errorLectura && pendientes && <p className="sb-error" role="alert">
            No pudimos consultar el estado. Revisa tu conexión y pulsa Actualizar.
          </p>}
          {consulta && <Conversacion consulta={consulta} lista={lista} />}
          {!pendientes ? <>
            <p role="status">{reactivada ? avisoReactivada
              : 'Por seguridad, vuelve a iniciar sesión para continuar.'}</p>
            <IniciarSesion />
          </> : cerrada ? (
            <p className="sb-cerrada">El administrador cerró la conversación. Ya no admite respuestas.</p>
          ) : <form onSubmit={enviar} className="sb-form">
            <label htmlFor="sb-mensaje">{consulta ? 'Agregar un mensaje' : '¿Qué problema tuviste?'}</label>
            <textarea id="sb-mensaje" name="mensaje" required minLength={10} maxLength={1200}
              rows={consulta ? 3 : 5} placeholder={consulta ? 'Agrega detalles para el administrador…'
                : 'Describe lo sucedido. Si conoces el código del pedido, puedes incluirlo aquí.'}
              value={mensaje} onChange={e => { setMensaje(e.target.value); setError(''); }}
              disabled={ocupado} aria-describedby="sb-ayuda" />
            <div id="sb-ayuda"><span>Mínimo 10 caracteres</span><span>{mensaje.length}/1200</span></div>
            <FotoAdjunta etiqueta="Imagen de respaldo (opcional)" valor={imagen} limite={5}
              onChange={setImagen} onBusyChange={setProcesando} disabled={ocupado} />
            <p className="sb-aviso">No incluyas contraseñas ni códigos de aprobación. Recibirás la respuesta en esta conversación.</p>
            {error && <p className="sb-error" role="alert">{error}</p>}
            <button className="sb-principal" type="submit" disabled={ocupado || procesando || !estado}>
              <Send size={17} aria-hidden="true" /> {ocupado ? 'Enviando…' : 'Enviar'}
            </button>
          </form>}
        </div>
      </dialog>
    </>
  );
}
