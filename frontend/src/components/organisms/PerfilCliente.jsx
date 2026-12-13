import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, CircleAlert, Crop, LockKeyhole, Save, X } from 'lucide-react';
import AvatarCliente from '../molecules/AvatarCliente';
import MedidorCuenta from '../atoms/MedidorCuenta';
import FotoAdjunta from '../molecules/FotoAdjunta';
import EncuadrePerfil from '../molecules/EncuadrePerfil';
import { perfilService } from '../../services/perfil.service';
import './PerfilCliente.css';

const dia = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' });

function EstadoCuenta({ cuenta, cerrar }) {
  const indicador = useRef(null);

  // Solo dar por vistos los códigos recibidos y cuando el medidor esté a la vista.
  useEffect(() => {
    const codigos = cuenta.historial.filter(f => f.sinLeer).map(f => f.codigo);
    if (!codigos.length) return;
    const solicitud = new AbortController();
    let visible = false;
    let enCurso = false;
    let timer;
    function revisar() {
      clearTimeout(timer);
      if (enCurso || !visible || document.hidden) return;
      timer = setTimeout(async () => {
        enCurso = true;
        try {
          await perfilService.leer(codigos, solicitud.signal);
        } catch {
          enCurso = false;
          if (!solicitud.signal.aborted) timer = setTimeout(revisar, 15000);
        }
      }, 250);
    }
    const vista = new IntersectionObserver(([dato]) => {
      visible = dato.isIntersecting && dato.intersectionRatio >= .4;
      revisar();
    }, { threshold: .4 });
    vista.observe(indicador.current);
    document.addEventListener('visibilitychange', revisar);
    return () => {
      clearTimeout(timer);
      solicitud.abort();
      vista.disconnect();
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [cuenta]);

  return (
    <section className="pc-estado" aria-label="Estado de mi cuenta">
      <div className="pc-resumen" ref={indicador}>
        <MedidorCuenta porcentaje={cuenta.porcentaje} />
        <div>
          <h3>Estado de tu cuenta</h3>
          <strong>{cuenta.restantes === 1 ? 'Te queda 1 oportunidad' : 'Te quedan ' + cuenta.restantes + ' oportunidades'}</strong>
          <p>{!cuenta.faltas && cuenta.restantes === 3
            ? 'Sin faltas de pago. Tu cuenta está al día.'
            : 'Cada falta de pago consume una oportunidad. Si se agotan, se bloquea el acceso.'}</p>
        </div>
      </div>
      {cuenta.historial.length > 0 && <div className="pc-faltas">
        <h3><CircleAlert size={18} aria-hidden="true" /> {cuenta.huboDesbloqueo ? 'Historial de faltas'
          : cuenta.historial.length === 1 ? 'Falta de pago' : 'Faltas de pago'}</h3>
        <ul>
          {cuenta.historial.map(f => <li key={f.codigo}>
            <div>
              {f.eliminado ? <strong>Pedido eliminado</strong> : <Link to={'/pedido/' + encodeURIComponent(f.codigo)} onClick={cerrar}>
                Pedido #{f.codigo.slice(-8).toUpperCase()} <ArrowUpRight size={16} aria-hidden="true" />
              </Link>}
              {f.fecha && <time dateTime={f.fecha}>{dia.format(new Date(f.fecha))}</time>}
            </div>
            <p>{f.motivo}</p>
          </li>)}
        </ul>
      </div>}
    </section>
  );
}

function DatosPerfil({ perfil, actualizar, ocupado, setOcupado }) {
  const [cambios, setCambios] = useState({});
  const [mensaje, setMensaje] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [editor, setEditor] = useState(null);
  const nombres = cambios.nombres ?? perfil.nombres;
  const foto = cambios.foto ?? perfil.foto ?? '';
  const cambioNombre = nombres.trim() !== perfil.nombres;
  const cambioFoto = foto !== (perfil.foto || '');
  const puedeGuardar = (cambioNombre || cambioFoto) && !ocupado && !procesando && !editor;

  function cambiar(dato) {
    setCambios(previo => ({ ...previo, ...dato }));
    setMensaje(null);
  }

  async function guardar(evento) {
    evento.preventDefault();
    if (!puedeGuardar) return;
    const cuerpo = {};
    if (cambioNombre) {
      cuerpo.nombres = nombres.trim().normalize();
      if (!/^\p{L}[\p{L}\p{M} .'’-]{1,49}$/u.test(cuerpo.nombres)) {
        setMensaje({ error: 'Escribe un nombre de 2 a 50 caracteres. Empieza con una letra y evita números.' });
        return;
      }
    }
    if (cambioFoto) cuerpo.foto = foto || null;
    setOcupado(true);
    setMensaje(null);
    try {
      const guardado = await perfilService.guardar(cuerpo);
      actualizar(guardado);
      setCambios({});
      setMensaje({ ok: 'Cambios guardados' });
    } catch (error) {
      setMensaje({ error: error.response?.data?.message || 'No pudimos guardar tu perfil. Vuelve a intentarlo.' });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={guardar} className="pc-form">
      <div className="pc-campos">
        <div className="pc-identidad">
          <AvatarCliente foto={foto} nombre={nombres.trim() || perfil.correo} tamano={52} />
          <div>
            <h3>{[perfil.nombres, perfil.apellidos].filter(Boolean).join(' ')}</h3>
            <div className="pc-correo">
              <LockKeyhole aria-hidden="true" size={14} />
              <span>{perfil.correo}</span>
            </div>
            <small>El correo de acceso no se puede cambiar.</small>
          </div>
        </div>
        <label className="pc-control">
          Nombres
          <input name="nombres" autoComplete="given-name" maxLength={50}
            disabled={ocupado} value={nombres} onChange={e => cambiar({ nombres: e.target.value })} />
        </label>
        <FotoAdjunta etiqueta="Foto de perfil" valor={foto} limite={5} disabled={ocupado}
          onChange={valor => valor ? setEditor({ origen: valor }) : cambiar({ foto: '', ajuste: null })}
          onBusyChange={setProcesando}>
          {foto && <button type="button" disabled={ocupado || procesando}
            onClick={() => setEditor(cambios.ajuste || { origen: foto })}>
            <Crop size={16} aria-hidden="true" /> Ajustar foto
          </button>}
        </FotoAdjunta>
        {editor && <EncuadrePerfil {...editor} cancelar={() => setEditor(null)}
          aplicar={(valor, ajuste) => {
            cambiar({ foto: valor, ajuste });
            setEditor(null);
          }} />}
      </div>
      <footer className="pc-guardar">
        {mensaje?.error && <p className="pc-error" role="alert">{mensaje.error}</p>}
        {mensaje?.ok && <p className="pc-exito" role="status"><Check size={17} aria-hidden="true" />{mensaje.ok}</p>}
        <button type="submit" disabled={!puedeGuardar}>
          <Save size={17} aria-hidden="true" /> {ocupado ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </footer>
    </form>
  );
}

export default function PerfilCliente({ email, avisos, actualizar, cerrar }) {
  const modal = useRef(null);
  const [perfil, setPerfil] = useState(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const hayFaltas = Boolean(perfil?.cuenta.historial.length);

  useEffect(() => {
    const ventana = modal.current;
    ventana.showModal();
    return () => ventana.close();
  }, []);

  useEffect(() => {
    // Una falta ya leída puede retirarse incluso después de limpiar el pedido.
    if (!hayFaltas || ocupado) return;
    const revisar = () => {
      if (!document.hidden) setIntento(valor => valor + 1);
    };
    const reloj = setInterval(revisar, 30000);
    window.addEventListener('focus', revisar);
    document.addEventListener('visibilitychange', revisar);
    return () => {
      clearInterval(reloj);
      window.removeEventListener('focus', revisar);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [hayFaltas, ocupado]);

  useEffect(() => {
    if (ocupado) return;
    const control = new AbortController();
    perfilService.obtener(control.signal).then(datos => {
      if (control.signal.aborted) return;
      if (datos.correo !== email) throw new Error('Sesión modificada');
      setPerfil(datos);
      actualizar(datos);
      setError(false);
    }).catch(() => {
      if (!control.signal.aborted) setError(true);
    });
    return () => control.abort();
  }, [email, avisos, intento, actualizar, ocupado]);

  return (
    <dialog ref={modal} className="pc-perfil" aria-labelledby="pc-titulo"
      onCancel={e => { e.preventDefault(); if (!ocupado) cerrar(); }}>
      <div className="pc-cabecera">
        <h2 id="pc-titulo">Mi perfil</h2>
        <button type="button" aria-label="Cerrar perfil" onClick={cerrar} disabled={ocupado}>
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      {error && <div className="pc-carga">
        <p role="alert">No pudimos actualizar tu perfil.</p>
        <button type="button" onClick={() => { setError(false); setIntento(intento + 1); }}>Volver a intentar</button>
      </div>}
      {!perfil && !error && <p className="pc-carga" role="status">Consultando tu cuenta…</p>}
      {perfil && <>
        <EstadoCuenta cuenta={perfil.cuenta} cerrar={cerrar} />
        <DatosPerfil perfil={perfil} ocupado={ocupado} setOcupado={setOcupado}
          actualizar={datos => { setPerfil(datos); actualizar(datos); }} />
      </>}
    </dialog>
  );
}
