import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck, CheckCircle2, ChevronLeft, ChevronRight, CircleCheckBig, Clock3, Eye, EyeOff, ImageOff, Inbox, LockKeyhole,
  Mail, Paperclip, RefreshCw, Search, Send, Trash2, X,
} from 'lucide-react';
import { AVISOS_MENSAJES, mensajesService } from '../../services/mensajes.service';
import { useAuth } from '../../hooks/useAuth';
import AvatarCliente from '../molecules/AvatarCliente';
import DesbloquearCuenta from '../molecules/DesbloquearCuenta';
import HistorialFaltas from '../molecules/HistorialFaltas';
import VerFoto from '../molecules/VerFoto';
import './AdminMensajes.css';

const estados = { '': 'Todos', pendiente: 'Pendientes', respondido: 'Respondidos', cerrado: 'Cerrados' };
const horaLima = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
const fecha = valor => valor ? horaLima.format(new Date(valor)) : '—';
const errorDe = (err, defecto) => err.response?.data?.message || defecto;
const actualizar = () => window.dispatchEvent(new Event(AVISOS_MENSAJES));

// Al cambiar el filtro o publicar una respuesta, descartar las lecturas anteriores.
function useLectura(consultar, revision) {
  const [lectura, setLectura] = useState(null);
  const [intento, setIntento] = useState(0);
  const control = useRef(null);
  const ultima = useRef(null);
  const guardar = useCallback(datos => {
    // La lista no tiene versión. Cada detalle sí, y puede incluir varias fotos.
    ultima.current = datos.version ? { consultar, version: datos.version } : null;
    setLectura({ consultar, datos });
  }, [consultar]);
  useEffect(() => {
    if (ultima.current?.consultar === consultar && ultima.current.version === revision) return;
    const actual = new AbortController();
    control.current = actual;
    const { signal } = actual;
    async function leer() {
      try {
        const datos = await consultar(signal);
        if (!signal.aborted) guardar(datos);
      } catch (err) {
        if (signal.aborted) return;
        const ausente = err.response?.status === 404;
        if (ausente) ultima.current = null;
        setLectura(previa => ({
          consultar, ausente,
          datos: !ausente && previa?.consultar === consultar ? previa.datos : null,
          error: ausente ? 'Esta conversación ya no está disponible.' : errorDe(err, 'No se pudieron cargar los mensajes.'),
        }));
      }
    }
    const timer = setTimeout(leer, 0);
    return () => { clearTimeout(timer); actual.abort(); };
  }, [consultar, revision, intento, guardar]);

  function aplicar(datos) {
    control.current?.abort();
    guardar(datos);
  }
  function recargar() {
    ultima.current = null;
    setIntento(n => n + 1);
  }
  const vista = lectura?.consultar === consultar ? lectura : null;
  return { ...vista, aplicar, recargar };
}

function Estado({ estado }) {
  if (estado === 'cerrado') return <span className="am-estado am-cerrado"><CircleCheckBig size={14} /> Cerrado</span>;
  return estado === 'pendiente'
    ? <span className="am-estado am-pendiente"><Clock3 size={14} /> Pendiente</span>
    : <span className="am-estado"><CheckCircle2 size={14} /> Respondido</span>;
}

function Fallo({ mensaje, reintentar }) {
  return <div className="am-error" role="alert">{mensaje}
    {reintentar && <button className="am-boton" type="button" onClick={reintentar}>Reintentar</button>}
  </div>;
}

function Fila({ consulta, abrir }) {
  const { nombre, correo, motivo, resumen, tipo, actualizado, estado, conFoto } = consulta;
  return (
    <div className="am-registro">
      <AvatarCliente nombre={nombre} foto={consulta.foto} tamano={40} />
      <button type="button" className="am-fila" onClick={abrir} aria-haspopup="dialog">
        <span className="am-remitente">
          <strong>{nombre}</strong><small>{correo}</small>
        </span>
        <span className="am-extracto">
          <strong>
            {tipo === 'bloqueo' ? <LockKeyhole size={15} aria-label="Revisión de bloqueo" /> : <Mail size={15} aria-label="Contacto" />}
            {conFoto && <Paperclip size={14} aria-label="Con adjunto" />} {motivo}
          </strong>
          <small>{resumen}</small>
        </span>
        <span className="am-actividad"><Estado estado={estado} /><small>{fecha(actualizado)}</small></span>
        <ChevronRight className="am-ir" size={18} />
      </button>
    </div>
  );
}

function Historial({ conversacion, nombre }) {
  const lista = useRef(null);
  useEffect(() => {
    const nodo = lista.current;
    nodo.scrollTop = nodo.scrollHeight;
  }, [conversacion.length]);
  return (
    <section className="am-historial" ref={lista} aria-label="Conversación" tabIndex={0}>
      {conversacion.map(({ autor, mensaje, fecha: enviado, imagen }, i) =>
        <article className={autor === 'admin' ? 'am-propio' : ''} key={i}>
          <header><strong>{autor === 'admin' ? 'Administración' : nombre}</strong>
            <time dateTime={enviado}>{fecha(enviado)}</time>
          </header>
          <p>{mensaje}</p>
          {imagen && <VerFoto imagen={imagen} titulo="Imagen adjunta" />}
        </article>
      )}
    </section>
  );
}

function Decision({ detalle, accion, cancelar, confirmar, ocupado, error }) {
  const { admin } = useAuth();
  const [confirmado, setConfirmado] = useState(false);
  const [visible, setVisible] = useState(false);
  const modal = useRef(null);
  const clave = useRef(null);
  const cierre = accion === 'cerrar';
  const fotos = accion === 'imagenes';
  const titulo = cierre ? 'Cerrar conversación' : fotos ? 'Eliminar adjuntos' : 'Eliminar conversación';

  useEffect(() => {
    const nodo = modal.current;
    nodo.showModal();
    const ocultar = () => setVisible(false);
    document.addEventListener('visibilitychange', ocultar);
    return () => {
      document.removeEventListener('visibilitychange', ocultar);
      nodo.close();
    };
  }, []);

  function enviar(evento) {
    evento.preventDefault();
    if (ocupado || (!cierre && !confirmado)) return;
    const password = clave.current?.value;
    if (clave.current) clave.current.value = '';
    setConfirmado(false);
    setVisible(false);
    confirmar(password);
  }

  return (
    <dialog className="am-decision" ref={modal} aria-labelledby="am-decision-titulo" aria-describedby="am-consecuencia"
      onCancel={e => { e.stopPropagation(); e.preventDefault(); if (!ocupado) cancelar(); }}>
      <form className={cierre ? 'am-finalizar' : 'am-limpieza'} onSubmit={enviar} autoComplete="off">
        <div>
          <h3 id="am-decision-titulo">{titulo}</h3>
          <p className="am-contexto">{detalle.nombre} · {detalle.correo}</p>
          <strong>{detalle.motivo}</strong>
        </div>
        <div id="am-consecuencia">
          {cierre
            ? 'Ambas partes podrán leer el historial, pero ya no podrán enviar mensajes en esta conversación.'
            : <>
              <strong>Esta acción es irreversible.</strong>
              <p>{fotos
                ? 'Los archivos adjuntos se borrarán para el cliente y la tienda. Los textos y la foto de perfil se conservarán.'
                : 'El historial y todos sus adjuntos se borrarán para el cliente y la tienda. La cuenta y sus pedidos se conservarán.'}</p>
            </>}
        </div>
        {!cierre && <>
          <div className="am-clave" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setVisible(false); }}>
            <input hidden readOnly type="email" name="username" autoComplete="username" value={admin?.correo || ''} />
            <label htmlFor="am-clave">Contraseña de administrador</label>
            <div>
              <input ref={clave} id="am-clave" type={visible ? 'text' : 'password'} name="password" required
                disabled={ocupado} minLength={5} maxLength={30} autoComplete="current-password" autoCapitalize="none" spellCheck={false} />
              <button type="button" className="am-boton" disabled={ocupado} aria-controls="am-clave"
                aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onMouseDown={e => { if (document.activeElement === clave.current) e.preventDefault(); }}
                onClick={() => setVisible(v => !v)}>
                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>
          <label className="am-consentir">
            <input type="checkbox" name="confirmarEliminacion" required disabled={ocupado}
              checked={confirmado} onChange={e => setConfirmado(e.target.checked)} />
            {fotos ? 'Confirmo que quiero borrar todos los adjuntos.' : 'Confirmo que quiero borrar toda la conversación.'}
          </label>
        </>}
        {error && <Fallo mensaje={error} />}
        <div className="am-acciones">
          <button className="am-boton" type="button" disabled={ocupado} onClick={cancelar}>Cancelar</button>
          <button className={'am-boton ' + (cierre ? 'am-principal am-confirmar-cierre' : 'am-peligro')}
            type="submit" disabled={ocupado || (!cierre && !confirmado)}>
            {ocupado ? 'Procesando…' : cierre ? 'Confirmar cierre' : 'Eliminar definitivamente'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Detalle({ codigo, version, cerrar, eliminado }) {
  const ventana = useRef(null);
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState('');
  const [decision, setDecision] = useState(null);
  const [errorAccion, setErrorAccion] = useState('');
  const [desbloqueando, setDesbloqueando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const consultar = useCallback(signal => mensajesService.detalleAdmin(codigo, signal), [codigo]);
  const { datos: detalle, aplicar, error, recargar, ausente } = useLectura(consultar, version);
  const cuenta = detalle?.tipo === 'bloqueo' && detalle.cuenta;

  useEffect(() => {
    const nodo = ventana.current;
    nodo.showModal();
    return () => nodo.close();
  }, []);

  function preparar(accion) {
    setAviso('');
    setErrorAccion('');
    setDecision(accion ? { accion, version: detalle.version } : null);
  }

  function actualizarTrasError(err) {
    if (err.response?.status === 404) {
      eliminado('La conversación ya se había eliminado.');
    } else if (err.response?.status === 409) {
      setDecision(null);
      recargar();
      actualizar();
    }
  }

  async function confirmar(password) {
    if (ocupado || !decision || decision.version !== detalle.version) return;
    setOcupado(true);
    setErrorAccion('');
    const { accion, version } = decision;
    try {
      if (accion === 'cerrar') {
        aplicar(await mensajesService.cerrar(codigo, { version }));
        setAviso('Conversación cerrada. El historial sigue disponible.');
      } else {
        const soloImagenes = accion === 'imagenes';
        const datos = await mensajesService.eliminar(codigo, { password, version, soloImagenes });
        if (datos.eliminado) {
          eliminado('Conversación y adjuntos eliminados para ambas partes.');
          return;
        }
        aplicar(datos);
        setAviso('Adjuntos eliminados para ambas partes.');
      }
      setDecision(null);
    } catch (err) {
      setErrorAccion(errorDe(err, 'No se pudo completar la acción. Revisa la conversación e inténtalo de nuevo.'));
      actualizarTrasError(err);
    } finally {
      setOcupado(false);
    }
  }

  async function enviar(evento) {
    evento.preventDefault();
    const mensaje = texto.trim();
    if (!mensaje || ocupado || detalle.estado === 'cerrado') return;
    setOcupado(true);
    setAviso('');
    setErrorEnvio('');
    try {
      aplicar(await mensajesService.responder(codigo, { mensaje, version: detalle.version }));
      setTexto('');
      setAviso('Respuesta enviada.');
    } catch (err) {
      setErrorEnvio(errorDe(err, 'No se pudo enviar la respuesta. Vuelve a intentarlo.'));
      actualizarTrasError(err);
    } finally {
      setOcupado(false);
    }
  }

  async function eliminarFalta(datos) {
    setOcupado(true);
    setAviso('');
    setErrorAccion('');
    try {
      const actualizado = await mensajesService.eliminarFalta(codigo, datos);
      aplicar(actualizado);
      setAviso(actualizado.cuenta?.manual ? 'Falta eliminada. El bloqueo manual sigue vigente.'
        : cuenta.bloqueada && !actualizado.cuenta?.bloqueada ? 'Falta eliminada. El cliente ya puede iniciar sesión.'
          : 'Falta eliminada. Se actualizó el historial del cliente.');
    } catch (err) {
      recargar();
      throw err;
    } finally {
      setOcupado(false);
    }
  }

  async function desbloquear(datos) {
    setOcupado(true);
    setAviso('');
    try {
      const actualizado = await mensajesService.desbloquear(codigo, datos);
      setDesbloqueando(false);
      aplicar(actualizado);
      setAviso(actualizado.estado === 'pendiente'
        ? 'Cuenta desbloqueada. Envía una respuesta para completar la atención.'
        : 'Cuenta desbloqueada. El cliente ya puede iniciar sesión.');
    } catch (err) {
      actualizarTrasError(err);
      throw err;
    } finally {
      setOcupado(false);
    }
  }

  return (
    <dialog className="am-detalle" ref={ventana} aria-labelledby="am-titulo"
      onCancel={evento => { evento.preventDefault(); if (!ocupado) cerrar(); }}>
      <header className="am-cabecera">
        <h2 id="am-titulo">{detalle?.motivo || 'Detalle del mensaje'}</h2>
        <button type="button" className="am-boton" aria-label="Cerrar detalle" disabled={ocupado} onClick={cerrar}>
          <X size={20} />
        </button>
      </header>
      <div className="am-cuerpo">
        {error && <Fallo mensaje={error} reintentar={!ausente && recargar} />}
        {!detalle && !error && <p role="status">Cargando conversación…</p>}
        {detalle && <>
          <div className="am-datos">
            <div className="am-identidad">
              <AvatarCliente nombre={detalle.nombre} foto={detalle.foto} tamano={48} />
              <div>
                <strong>{detalle.nombre}</strong> {detalle.invitado && <small>· Invitado</small>}
                <p>{detalle.correo}{detalle.telefono && ' · ' + detalle.telefono}</p>
                {detalle.verificado && <small className="am-verificado"><BadgeCheck size={15} /> Correo verificado</small>}
              </div>
            </div>
            <Estado estado={detalle.estado} />
          </div>
          {cuenta && <section className="am-cuenta" aria-label="Estado de la cuenta">
            <strong>{cuenta.bloqueada ? 'Cuenta bloqueada' : 'Cuenta activa'} · {cuenta.porcentaje}%</strong>
            <p>{cuenta.restantes === 1 ? '1 oportunidad restante' : cuenta.restantes + ' oportunidades restantes'}</p>
            {cuenta.bloqueada && cuenta.motivo && <p>{cuenta.motivo}</p>}
            <HistorialFaltas cuenta={cuenta} correo={detalle.correo} disabled={ocupado || !!error || (cuenta.bloqueada && desbloqueando)}
              onEliminar={eliminarFalta} />
            {cuenta.bloqueada && <DesbloquearCuenta cuenta={cuenta} correo={detalle.correo}
              abierto={desbloqueando} onCambio={setDesbloqueando} disabled={ocupado} onDesbloquear={desbloquear} />}
          </section>}
          <Historial conversacion={detalle.conversacion} nombre={detalle.nombre} />
          {aviso && <p className="am-exito" role="status">{aviso}</p>}
          {errorAccion && !decision && <Fallo mensaje={errorAccion} />}
          {decision && decision.version !== detalle.version && <Fallo mensaje="La conversación cambió. Revisa los datos antes de continuar." />}
          {detalle.estado === 'cerrado' ? (
            <div className="am-archivo">
              <p>Este historial es de solo lectura.</p>
              <div className="am-acciones">
                {detalle.conFoto && <button type="button" className="am-boton am-quitar-fotos"
                  onClick={() => preparar('imagenes')} disabled={ocupado}>
                  <ImageOff size={17} /> Eliminar adjuntos
                </button>}
                <button type="button" className="am-boton am-eliminar" disabled={ocupado} onClick={() => preparar('todo')}>
                  <Trash2 size={17} /> Eliminar conversación
                </button>
              </div>
            </div>
          ) : <form className="am-respuesta" onSubmit={enviar}>
            <div className="am-leyenda">
              <label htmlFor="am-respuesta">Respuesta al cliente</label>
              <small>{texto.length} / 1200</small>
            </div>
            <textarea id="am-respuesta" name="respuesta" rows="2" value={texto} maxLength={1200} required
              disabled={ocupado} onChange={evento => { setTexto(evento.target.value); setAviso(''); setErrorEnvio(''); }}
              placeholder="Escribe tu respuesta aquí…" />
            {errorEnvio && <Fallo mensaje={errorEnvio} />}
            <div className="am-acciones">
              {detalle.estado === 'respondido' &&
                <button type="button" className="am-boton am-cerrar-hilo" onClick={() => preparar('cerrar')}
                  disabled={ocupado || !!texto.trim()}>
                  <CircleCheckBig size={17} /> Cerrar conversación
                </button>}
              <button type="submit" className="am-boton am-principal" disabled={ocupado || !texto.trim()}>
                <Send size={16} /> Enviar respuesta
              </button>
            </div>
          </form>}
          {decision && decision.version === detalle.version && <Decision accion={decision.accion}
            detalle={detalle} confirmar={confirmar} cancelar={() => preparar(null)} ocupado={ocupado} error={errorAccion} />}
        </>}
      </div>
    </dialog>
  );
}

export default function AdminMensajes() {
  const { revision, pendientes } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const codigo = params.get('codigo');
  const [busqueda, setBusqueda] = useState('');
  const [borrado, setBorrado] = useState(null);
  const [filtros, setFiltros] = useState({ estado: '', tipo: '', q: '', page: 1 });
  const cambiar = valores => setFiltros(prev => ({ ...prev, page: 1, ...valores }));
  useEffect(() => {
    if (busqueda.trim() === filtros.q) return;
    const timer = setTimeout(() => cambiar({ q: busqueda.trim() }), 350);
    return () => clearTimeout(timer);
  }, [busqueda, filtros.q]);
  const consultar = useCallback(signal => mensajesService.admin({ ...filtros, signal }), [filtros]);
  const { datos, error, aplicar, recargar } = useLectura(consultar, revision);
  const { mensajes = [], total = 0, page = 1, totalPages = 1 } = datos || {};
  const version = mensajes.find(m => m.codigo === codigo)?.version ?? 'fuera-' + revision;

  function eliminado(mensaje) {
    setParams({}, { replace: true });
    setBorrado({ codigo, mensaje });
    if (datos && mensajes.some(item => item.codigo === codigo)) {
      aplicar({ ...datos, mensajes: mensajes.filter(item => item.codigo !== codigo), total: Math.max(0, total - 1) });
      if (mensajes.length === 1 && page > 1) cambiar({ page: page - 1 });
    }
    recargar();
    actualizar();
  }

  return (
    <section className="am-mensajes">
      <header className="am-portada">
        <div>
          <h1>Mensajes</h1>
          <p>Consultas de contacto y solicitudes de desbloqueo.</p>
        </div>
        <button type="button" className="am-boton" onClick={actualizar}><RefreshCw size={16} /> Actualizar</button>
      </header>
      {borrado && <div className="am-exito am-noticia" role="status">{borrado.mensaje}
        <button type="button" className="am-boton" onClick={() => setBorrado(null)} aria-label="Ocultar aviso"><X size={17} /></button>
      </div>}
      <div className="am-panel">
        <div className="am-filtros">
          <label className="am-busqueda">
            <Search size={18} />
            <input type="search" placeholder="Nombre, correo o código" aria-label="Buscar mensajes"
              value={busqueda} maxLength={150} onChange={evento => setBusqueda(evento.target.value)} />
          </label>
          <select aria-label="Tipo de consulta" value={filtros.tipo} onChange={evento => cambiar({ tipo: evento.target.value })}>
            <option value="">Todos los tipos</option>
            <option value="contacto">Contacto</option>
            <option value="bloqueo">Desbloqueo</option>
          </select>
          <div className="am-estados" role="group" aria-label="Estado de la consulta">
            {Object.entries(estados).map(([estado, titulo]) =>
              <button type="button" key={estado} aria-pressed={filtros.estado === estado} onClick={() => cambiar({ estado })}>
                {titulo}{estado === 'pendiente' && pendientes > 0 && <span>{pendientes}</span>}
              </button>
            )}
          </div>
        </div>
        {error && <Fallo mensaje={error} reintentar={actualizar} />}
        {!datos && !error && <p className="am-vacio" role="status">Cargando mensajes…</p>}
        {datos && !mensajes.length && <p className="am-vacio" role="status">
          <Inbox size={32} />{filtros.q || filtros.estado || filtros.tipo ? 'No hay mensajes con estos filtros.' : 'No hay mensajes por ahora.'}
        </p>}
        {mensajes.map(consulta => <Fila key={consulta.codigo} consulta={consulta} abrir={() => { setBorrado(null); setParams({ codigo: consulta.codigo }); }} />)}
        {datos && <footer className="am-pie">
          <span>{total === 1 ? '1 conversación' : total + ' conversaciones'} · Hora de Lima</span>
          {(totalPages > 1 || filtros.page > 1) && <div>
            <button type="button" className="am-boton" aria-label="Página anterior" disabled={page <= 1}
              onClick={() => cambiar({ page: page - 1 })}><ChevronLeft size={17} /></button>
            {page} de {Math.max(totalPages, 1)}
            <button type="button" className="am-boton" aria-label="Página siguiente" disabled={page >= totalPages}
              onClick={() => cambiar({ page: page + 1 })}><ChevronRight size={17} /></button>
          </div>}
        </footer>}
      </div>
      {/^[a-f\d]{32}$/i.test(codigo) && codigo !== borrado?.codigo && <Detalle key={codigo} codigo={codigo} version={version} eliminado={eliminado}
        cerrar={() => setParams({}, { replace: true })} />}
    </section>
  );
}
