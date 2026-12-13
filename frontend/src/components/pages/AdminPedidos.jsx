import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2, ChevronLeft, ChevronRight, Download, ExternalLink,
  ImageMinus, Inbox, LockKeyhole, Trash2, Phone, QrCode, RefreshCw, Search, Share2, Store, Truck, X,
} from 'lucide-react';
import { AVISOS_PEDIDOS, centimosDelPrecio, pedidosService } from '../../services/pedidos.service';
import ClaveAdmin from '../molecules/ClaveAdmin';
import HistorialFaltas from '../molecules/HistorialFaltas';
import { useLeerPedido } from '../../hooks/useAvisosPedidos';
import DesbloquearCuenta from '../molecules/DesbloquearCuenta';
import AvatarCliente from '../molecules/AvatarCliente';
import VerFoto from '../molecules/VerFoto';
import './AdminPedidos.css';

const estados = {
  pendiente: 'Pendiente', revision: 'En revisión', pagado: 'Pagado',
  anulado: 'Anulado', anterior: 'Anterior',
};
const filtros = { '': 'Todos', pendiente: 'Pendientes', revision: 'En revisión', pagado: 'Pagados', anulado: 'Anulados', anterior: 'Anteriores' };
const metodos = { yape: 'Yape', anterior: 'Anterior' };
const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const horaLima = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
const fecha = (valor) => valor ? horaLima.format(new Date(valor)) : '—';
const mensaje = (error, defecto) => error.response?.data?.message || defecto;

// Una sola petición por vista. Al cambiar de filtro o cobrar, descartar respuestas atrasadas.
function useConsulta(consultar, intervalo = 0) {
  const [respuesta, setRespuesta] = useState(null);
  const [version, setVersion] = useState(0);
  const actual = useRef(null);
  const actualizar = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const control = new AbortController();
    actual.current = control;
    const { signal } = control;
    let reloj;
    let ocupado = false;
    async function leer() {
      if (signal.aborted || ocupado) return;
      clearTimeout(reloj);
      ocupado = true;
      try {
        const datos = await consultar(signal);
        if (!signal.aborted) setRespuesta({ consultar, datos });
      } catch (error) {
        if (!signal.aborted) setRespuesta((previa) => ({
          consultar, datos: ![401, 403, 404].includes(error.response?.status) && previa?.consultar === consultar ? previa.datos : null,
          error: mensaje(error, 'No se pudo actualizar la información. Vuelve a intentarlo.'),
        }));
      } finally {
        ocupado = false;
        if (intervalo && !signal.aborted && !document.hidden) reloj = setTimeout(leer, intervalo);
      }
    }
    function visibilidad() {
      if (document.hidden) clearTimeout(reloj);
      else leer();
    }
    leer();
    if (intervalo) {
      document.addEventListener('visibilitychange', visibilidad);
      window.addEventListener('focus', visibilidad);
    }
    return () => {
      control.abort();
      clearTimeout(reloj);
      document.removeEventListener('visibilitychange', visibilidad);
      window.removeEventListener('focus', visibilidad);
    };
  }, [consultar, intervalo, version]);

  function aplicar(datos) {
    actual.current?.abort();
    setRespuesta({ consultar, datos });
  }
  const vista = respuesta?.consultar === consultar ? respuesta : null;
  return { ...vista, actualizar, aplicar };
}

function Ventana({ titulo, cerrar, ocupado, aviso, children }) {
  const dialogo = useRef(null);
  useEffect(() => {
    const ventana = dialogo.current;
    ventana.showModal();
    return () => ventana.close();
  }, []);
  useEffect(() => {
    if (aviso) dialogo.current.scrollTop = 0;
  }, [aviso]);
  return (
    <dialog className="ap-ventana" ref={dialogo} aria-labelledby="ap-titulo"
      onCancel={(e) => {
        if (e.currentTarget !== e.target) return;
        e.preventDefault();
        if (!ocupado) cerrar();
      }}>
      <div className="ap-cabecera">
        <h2 id="ap-titulo">{titulo}</h2>
        <button type="button" onClick={cerrar} disabled={ocupado} aria-label="Cerrar ventana"><X size={19} /></button>
      </div>
      <div className="ap-contenido">{children}</div>
    </dialog>
  );
}

function Estado({ estado }) {
  return <span className={'ap-estado ap-' + estado}>{estados[estado] || 'Sin estado'}</span>;
}

function Boleta({ codigo, prueba }) {
  const [aviso, setAviso] = useState('');
  const [pdf, setPdf] = useState(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    const control = new AbortController();
    let url;
    pedidosService.pdf(codigo, control.signal).then((archivo) => {
      if (control.signal.aborted) return;
      url = URL.createObjectURL(archivo);
      setPdf({ url, nombre: archivo.name, archivo, intento });
    }).catch(() => {
      if (!control.signal.aborted) setPdf({ error: true, intento });
    });
    return () => {
      control.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [codigo, intento]);
  if (pdf?.intento !== intento) return <p role="status">Cargando boleta…</p>;
  if (pdf.error) return <button onClick={() => setIntento(intento + 1)}>Volver a cargar la boleta</button>;
  return (
    <div className="ap-acciones">
      <a href={pdf.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Abrir PDF</a>
      <a href={pdf.url} download={pdf.nombre}><Download size={16} /> Descargar PDF</a>
      {!prueba && navigator.share && navigator.canShare?.({ files: [pdf.archivo] }) && (
        <button type="button" onClick={async () => {
          try {
            await navigator.share({ title: 'Boleta de pedido ELECTRONOVA', files: [pdf.archivo] });
          } catch (error) {
            if (error.name !== 'AbortError') setAviso('Descarga el PDF y adjúntalo como documento.');
          }
        }}><Share2 size={16} /> Compartir boleta</button>
      )}
      {aviso && <span role="status">{aviso}</span>}
    </div>
  );
}

function Contacto({ nombre, telefono }) {
  return <li>
    {nombre && <span>{nombre}</span>}
    {/^9\d{8}$/.test(telefono) ? (
      <a href={'tel:+51' + telefono} className="ap-telefono" aria-label={'Llamar a ' + (nombre || telefono)}>
        <Phone size={14} aria-hidden="true" /> {telefono}
      </a>
    ) : <strong>{telefono}</strong>}
  </li>;
}

function Cliente({ cliente, detalle = false }) {
  return <div className="ap-cliente">
    <AvatarCliente foto={cliente?.foto} nombre={cliente?.nombre} tamano={detalle ? 48 : 40} />
    <div>{cliente?.nombre || 'Sin datos'}<small>{cliente?.correo}</small></div>
  </div>;
}

function Entrega({ entrega, cliente }) {
  const envio = entrega?.tipo === 'envio';
  const mismaZona = envio && entrega.distrito && entrega.provincia &&
    !entrega.distrito.localeCompare(entrega.provincia, 'es', { sensitivity: 'base' });
  return <div className="ap-campos ap-entrega">
    <section>
      <h3>Cliente</h3>
      <Cliente cliente={cliente} detalle />
      {entrega?.telefono && <>
        {envio && <h4>Contactos de entrega</h4>}
        <ol className="ap-contactos">
          <Contacto nombre={envio && (entrega.nombreContacto || cliente?.nombre)} telefono={entrega.telefono} />
          {envio && entrega.contactos?.map(c => <Contacto key={c.telefono} {...c} />)}
        </ol>
      </>}
    </section>
    <section>
      <h3>{envio ? <><Truck size={18} aria-hidden="true" /> Envío a domicilio</>
        : entrega?.tipo === 'recojo' ? <><Store size={18} aria-hidden="true" /> Recojo en tienda</> : 'Entrega'}</h3>
      {envio && <>
        <p>{entrega.direccion}</p>
        {entrega.distrito && <p><strong>{mismaZona ? 'Distrito y provincia' : 'Distrito'}</strong> · {entrega.distrito}</p>}
        {!mismaZona && entrega.provincia && <p><strong>Provincia</strong> · {entrega.provincia}</p>}
        {entrega.referencia && <><h4>Referencia</h4><p>{entrega.referencia}</p></>}
        {entrega.fotoReferencia && <VerFoto imagen={entrega.fotoReferencia} titulo="Foto de referencia" />}
      </>}
      {!envio && entrega?.tipo !== 'recojo' && <p>Sin datos</p>}
    </section>
  </div>;
}

const limpiarMotivo = valor => valor.trim().replace(/\s+/g, ' ');

function BloquearCuenta({ cliente, ejecutar, cerrar, ocupado, bloqueado }) {
  const [motivo, setMotivo] = useState('');
  const [verificado, setVerificado] = useState(false);
  const permitido = !ocupado && !bloqueado && verificado && limpiarMotivo(motivo).length >= 5;

  function enviar(e) {
    e.preventDefault();
    if (!permitido) return;
    const campo = e.currentTarget.elements.password;
    const password = campo.value;
    campo.value = '';
    setVerificado(false);
    ejecutar('bloquear', { motivo: limpiarMotivo(motivo), password });
  }

  return <form className="ap-form ap-bloqueo" onSubmit={enviar} autoComplete="off">
    <h3>Bloquear el acceso de este cliente</h3>
    <p>La cuenta de <strong>{cliente?.correo}</strong> perderá acceso de inmediato, incluso en sesiones abiertas.
      El pedido conservará su estado.</p>
    <label>Motivo del bloqueo
      <textarea name="motivo" required minLength={5} maxLength={180} rows={3} value={motivo}
        placeholder="Explica al cliente por qué se bloquea su cuenta"
        onChange={e => { setMotivo(e.target.value); setVerificado(false); }} />
      <small>De 5 a 180 caracteres. El cliente podrá leer este motivo.</small>
    </label>
    <ClaveAdmin />
    <label className="ap-comprobar">
      <input type="checkbox" name="confirmarBloqueo" required checked={verificado} onChange={e => setVerificado(e.target.checked)} />
      Verifiqué la identidad del cliente y quiero bloquear su cuenta ahora.
    </label>
    <div className="ap-acciones">
      <button className="ap-peligro" type="submit" disabled={!permitido}>{ocupado ? 'Bloqueando…' : 'Confirmar bloqueo'}</button>
      <button type="button" disabled={ocupado} onClick={cerrar}>Cancelar</button>
    </div>
  </form>;
}

function CuentaCliente({ cuenta, cliente, abierto, cambiar, ejecutar, ocupado, bloqueado }) {
  const { porcentaje, faltas, restantes, bloqueada, manual } = cuenta;
  return <section className="ap-cuenta" aria-label="Estado de la cuenta">
    <div className="ap-estado-cuenta">
      <strong className="ap-porcentaje" style={{ '--avance': porcentaje + '%', '--anillo': bloqueada ? '#ba3042' : restantes < 3 ? '#c57206' : '#009689' }}>
        <span>{porcentaje}%</span>
      </strong>
      <div>
        <h3>{bloqueada ? 'Cuenta bloqueada' : 'Cuenta del cliente'}</h3>
        <p>{faltas === 1 ? '1 falta' : faltas + ' faltas'} en total · {bloqueada ? (manual ? 'Bloqueo manual' : 'Límite alcanzado')
          : restantes === 1 ? '1 oportunidad restante' : restantes + ' oportunidades restantes'}</p>
      </div>
      {!bloqueada && !abierto && <button type="button" className="ap-abrir-bloqueo" disabled={ocupado || bloqueado}
        onClick={() => cambiar(true)}>
        <LockKeyhole size={15} aria-hidden="true" /> Bloquear cuenta
      </button>}
    </div>
    {bloqueada && manual && cuenta.motivo && <p className="ap-razon-bloqueo">{cuenta.motivo}</p>}
    <HistorialFaltas cuenta={cuenta} correo={cliente?.correo} disabled={ocupado || bloqueado || abierto}
      onEliminar={datos => ejecutar('eliminarFalta', datos)} />
    {bloqueada && <DesbloquearCuenta cuenta={cuenta} correo={cliente?.correo} disabled={ocupado || bloqueado}
      abierto={abierto} onCambio={cambiar} onDesbloquear={datos => ejecutar('desbloquear', datos)} />}
    {!bloqueada && abierto && <BloquearCuenta cliente={cliente} ejecutar={ejecutar}
      ocupado={ocupado} bloqueado={bloqueado} cerrar={() => cambiar(false)} />}
  </section>;
}

function GestionCobro({ pedido, ejecutar, ocupado, bloqueado }) {
  const [anular, setAnular] = useState(false);
  const [importe, setImporte] = useState('');
  const [referencia, setReferencia] = useState('');
  const [motivo, setMotivo] = useState('');
  const [falta, setFalta] = useState(false);
  const [verificado, setVerificado] = useState(false);
  const permiteFalta = pedido.estado === 'revision' && pedido.cuenta && !pedido.cuenta.bloqueada;
  const registrarFalta = Boolean(permiteFalta && falta);
  const informada = pedido.pago?.operacion?.trim().toUpperCase();
  const importeCentimos = /^\d+(?:[.,]\d{1,2})?$/.test(importe)
    ? centimosDelPrecio(importe.replace(',', '.')) : null;
  const coincide = Number.isSafeInteger(importeCentimos) && importeCentimos === centimosDelPrecio(pedido.total);
  const operacionValida = /^[a-z0-9-]{5,40}$/i.test(referencia.trim());
  const coincideOperacion = !informada || informada === referencia.trim().toUpperCase();
  const permitido = verificado && !ocupado && !bloqueado && (
    anular ? limpiarMotivo(motivo).length >= 5 : coincide && operacionValida && coincideOperacion
  );

  function enviar(e) {
    e.preventDefault();
    if (!permitido) return;
    setVerificado(false);
    const campo = e.currentTarget.elements.password;
    const password = campo.value;
    campo.value = '';
    if (anular) ejecutar('anular', { motivo: limpiarMotivo(motivo), password, falta: registrarFalta });
    else ejecutar('confirmar', { importeCentimos, referencia: referencia.trim().toUpperCase(), password });
  }

  return (
    <form className="ap-form" onSubmit={enviar} autoComplete="off">
      {anular ? <>
        <h3>Anular pedido</h3>
        <label>Motivo de la anulación
          <textarea name="motivo" required minLength={5} maxLength={180} rows={3} value={motivo}
            placeholder="Explica al cliente qué ocurrió y qué puede hacer"
            onChange={(e) => { setMotivo(e.target.value); setVerificado(false); }} />
          <small>De 5 a 180 caracteres. El cliente verá este mensaje en su pedido.</small>
        </label>
        {permiteFalta && <div className={'ap-falta' + (registrarFalta ? ' ap-falta-activa' : '')}>
          <label className="ap-comprobar">
            <input type="checkbox" name="falta" checked={falta} aria-describedby="ap-efecto-falta"
              onChange={e => { setFalta(e.target.checked); setVerificado(false); }} />
            Registrar una falta por reporte de pago falso verificado
          </label>
          <p id="ap-efecto-falta" aria-live="polite">{!registrarFalta
            ? 'Esta anulación conservará el porcentaje del cliente. Marca la casilla solo si comprobaste la falsedad del reporte.'
            : pedido.cuenta.restantes === 1
              ? 'Esta falta agotará la última oportunidad y bloqueará la cuenta de inmediato.'
              : 'El cliente recibirá un aviso. Su porcentaje bajará de ' + pedido.cuenta.porcentaje + '% a ' +
                Math.round((pedido.cuenta.restantes - 1) * 100 / 3) + '%.'}</p>
        </div>}
      </> : <>
        <h3>Verificar abono en Yape</h3>
        <p>Comprueba el abono en los movimientos de tu cuenta Yape. La captura o el aviso del cliente por sí solos no acreditan el pago.</p>
        {!informada && pedido.pago?.captura && <p className="ap-solo-foto">El cliente solo adjuntó una captura.
          Ingresa el número de operación de tu propio movimiento en Yape.</p>}
        <div className="ap-campos">
          <label>Importe recibido (S/)
            <input type="text" required name="importeRecibido" autoComplete="off" inputMode="decimal" placeholder="0.00" maxLength={16} value={importe}
              onChange={(e) => { setImporte(e.target.value); setVerificado(false); }} />
            {importe && !coincide && <small>El importe debe coincidir con el total.</small>}
          </label>
          <label>N.º de operación de Yape
            <input type="text" name="numeroOperacion" autoComplete="off" spellCheck={false} value={referencia} required minLength={5} maxLength={40}
              onChange={(e) => { setReferencia(e.target.value); setVerificado(false); }} />
            <small aria-live="polite">{referencia.includes('@') ? 'Borra el correo y escribe la operación de Yape.'
              : referencia && !coincideOperacion ? 'La operación no coincide con la informada.' : 'De 5 a 40 letras, números o guiones.'}</small>
          </label>
        </div>
      </>}
      <ClaveAdmin key={String(anular)} />
      <label className="ap-comprobar">
        <input type="checkbox" name="verificado" required checked={verificado} onChange={(e) => setVerificado(e.target.checked)} />
        {anular ? (registrarFalta
          ? 'Verifiqué que no hubo abono y confirmo la anulación con una falta.'
          : 'Verifiqué que no se recibió el dinero y deseo anular este pedido.')
          : 'Confirmo que recibí ' + soles.format(pedido.total) + ' en mi cuenta Yape.'}
      </label>
      <div className="ap-acciones">
        <button className={anular ? 'ap-peligro' : 'ap-principal'} type="submit" disabled={!permitido}>
          {ocupado ? 'Registrando…' : anular ? 'Confirmar anulación' : 'Confirmar pago'}
        </button>
        <button type="button" disabled={ocupado} onClick={() => { setAnular(!anular); setVerificado(false); setFalta(false); }}>
          {anular ? 'Volver' : 'Anular pedido'}
        </button>
      </div>
    </form>
  );
}

function LimpiarPedido({ pedido, ocupado, bloqueado, ejecutar, opcion, cambiar }) {
  const [confirmado, setConfirmado] = useState(false);
  const [error, setError] = useState('');
  const titulo = useRef(null);
  const soloImagenes = opcion === 'imagenes';
  const pagado = pedido.estado === 'pagado';
  const fechaCierre = pagado ? pedido.pago?.fecha : pedido.pago?.fechaAnulacion;

  useEffect(() => {
    if (opcion) {
      titulo.current?.focus({ preventScroll: true });
      titulo.current?.scrollIntoView({ block: 'center' });
    }
  }, [opcion]);

  function elegir(valor) {
    setConfirmado(false);
    setError('');
    cambiar(valor);
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (ocupado || bloqueado || !confirmado || !opcion) return;
    const campo = evento.currentTarget.elements.password;
    const password = campo.value;
    campo.value = '';
    setConfirmado(false);
    setError('');
    try {
      await ejecutar('eliminar', { password, estado: pedido.estado, soloImagenes });
    } catch (err) {
      setError(mensaje(err, 'No se pudo confirmar la eliminación. Revisa el pedido e inténtalo de nuevo.'));
    }
  }

  if (!opcion) return <section className="ap-limpiar" aria-label="Limpieza del pedido">
    <div>
      <h3>Limpieza del pedido</h3>
      {fechaCierre && <small>{pagado ? 'Pagado' : 'Anulado'} el {fecha(fechaCierre)} · Lima</small>}
    </div>
    <div className="ap-acciones">
      {pedido.tieneImagenes && <button type="button" className="ap-borrar-imagenes" onClick={() => elegir('imagenes')}
        disabled={ocupado || bloqueado}>
        <ImageMinus size={16} aria-hidden="true" /> Eliminar imágenes
      </button>}
      <button type="button" className="ap-borrar-pedido" onClick={() => elegir('pedido')} disabled={ocupado || bloqueado}>
        <Trash2 size={16} aria-hidden="true" /> Eliminar pedido
      </button>
    </div>
  </section>;

  if (soloImagenes && !pedido.tieneImagenes) return <section className="ap-limpiar">
    <p role="status">Las imágenes de este pedido ya se eliminaron.</p>
    <div className="ap-acciones">
      <button type="button" disabled={ocupado} onClick={() => elegir('')}>Volver al pedido</button>
    </div>
  </section>;

  return <form className="ap-form ap-limpieza" onSubmit={enviar} aria-labelledby="ap-aviso-borrar" autoComplete="off">
    <h3 id="ap-aviso-borrar" ref={titulo} tabIndex={-1}>
      {soloImagenes ? 'Eliminar las imágenes del pedido' : 'Eliminar el pedido'} #{pedido.codigo.slice(-8).toUpperCase()}
    </h3>
    <p className="ap-advertencia">
      <strong>Esta acción es irreversible.</strong> {soloImagenes
        ? 'Se borrarán los adjuntos y las copias de imágenes guardadas en este pedido. El pedido y sus datos se conservarán.'
        : 'El pedido y sus adjuntos desaparecerán para el cliente y la tienda.'}
      {pagado && (soloImagenes ? ' La boleta seguirá disponible.' : ' La boleta también se eliminará. Descárgala antes si necesitas conservar una copia.')}
    </p>
    <p>{soloImagenes ? 'La foto de perfil, el QR configurado y las fotos del catálogo se conservarán.'
      : 'Se mantienen los controles contra pagos duplicados y las faltas de la cuenta. Las copias ya descargadas no se borran.'}</p>
    {!soloImagenes && pedido.cuenta?.bloqueada && <p>Si es el último pedido de esta cuenta, el cliente podrá solicitar una revisión desde la pantalla de bloqueo.</p>}
    <ClaveAdmin />
    <label className="ap-comprobar">
      <input type="checkbox" name="confirmarEliminacion" required checked={confirmado}
        onChange={e => setConfirmado(e.target.checked)} disabled={ocupado} />
      {soloImagenes ? 'Confirmo que ya no necesitamos estas imágenes.'
        : 'Confirmo que no quedan entregas ni gestiones pendientes y quiero eliminar este pedido.'}
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="ap-acciones">
      <button type="submit" className="ap-peligro" disabled={ocupado || bloqueado || !confirmado}>
        {ocupado ? 'Eliminando…' : soloImagenes ? 'Confirmar eliminación de imágenes' : 'Confirmar eliminación del pedido'}
      </button>
      <button type="button" disabled={ocupado} onClick={() => elegir('')}>Cancelar</button>
    </div>
  </form>;
}

function Detalle({ codigo, cerrar, actualizarLista, eliminado }) {
  const consultar = useCallback((signal) => pedidosService.obtener(codigo, signal), [codigo]);
  const { datos: pedido, error, actualizar, aplicar } = useConsulta(consultar, 15000);
  useLeerPedido(pedido);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState('');
  const [aviso, setAviso] = useState('');
  const [accionCuenta, setAccionCuenta] = useState('');
  const { pago, cliente, entrega, estado, metodo, cuenta } = pedido || {};
  const accionDisponible = cuenta?.bloqueada ? 'desbloquear' : 'bloquear';
  const gestionandoCuenta = cuenta && accionCuenta === accionDisponible;
  const abierto = estado === 'pendiente' || estado === 'revision';
  const limpiando = ['pedido', 'imagenes'].includes(accionCuenta) ? accionCuenta : '';

  async function ejecutar(accion, datos) {
    if (ocupado || error) return;
    setOcupado(true);
    setFallo('');
    setAviso('');
    try {
      const ficha = await pedidosService[accion](codigo, datos);
      if (accion === 'eliminar' && ficha.eliminado) {
        eliminado();
        return;
      }
      aplicar(ficha);
      // Mantener la sincronización si el administrador deja el detalle abierto.
      actualizar();
      if (accion === 'eliminar') {
        setAccionCuenta('');
        setAviso('Se eliminaron las imágenes. El pedido sigue disponible.');
      } else if (accion === 'eliminarFalta') {
        setAviso(ficha.cuenta?.manual ? 'Falta eliminada. El bloqueo manual sigue vigente.'
          : cuenta.bloqueada && !ficha.cuenta?.bloqueada ? 'Falta eliminada. El cliente ya puede iniciar sesión.'
            : 'Falta eliminada. Se actualizó el historial del cliente.');
      } else if (accion === 'bloquear' || accion === 'desbloquear') {
        setAccionCuenta('');
        setAviso(accion === 'bloquear' ? 'Cuenta bloqueada. El pedido conserva su estado.'
          : 'Cuenta desbloqueada con ' + (ficha.cuenta.restantes === 1 ? '1 oportunidad.' : ficha.cuenta.restantes + ' oportunidades.'));
      } else if (accion === 'confirmar') {
        setAviso('Pago confirmado. La boleta está disponible.');
      } else {
        setAviso(!ficha.pago?.falta ? 'Pedido anulado sin registrar una falta.'
          : ficha.cuenta?.bloqueada ? 'Se agotaron las oportunidades. Pedido anulado y cuenta bloqueada.'
            : 'Pedido anulado. Se registró una falta y se notificó al cliente.');
      }
    } catch (err) {
      actualizar();
      if (['desbloquear', 'eliminar', 'eliminarFalta'].includes(accion)) throw err;
      setFallo(mensaje(err, 'No se pudo confirmar el cambio. Revisa el estado antes de volver a intentarlo.'));
    } finally {
      setOcupado(false);
      actualizarLista();
    }
  }

  return (
    <Ventana titulo="Detalle del pedido" cerrar={cerrar} ocupado={ocupado} aviso={aviso || fallo}>
      {error && <div role="alert">{error} <button onClick={actualizar}>Reintentar</button></div>}
      {fallo && <p role="alert">{fallo}</p>}
      {!pedido && !error && <p role="status">Consultando pedido…</p>}
      {pedido && <>
        <div className="ap-resumen">
          <div><Estado estado={estado} /> <strong>{metodos[metodo]}</strong></div>
          <strong>{soles.format(pedido.total)}</strong>
        </div>
        {pedido.cobro?.prueba && <p className="ap-prueba" role="alert">Operación de prueba. No hay un cobro real. No despaches este pedido.</p>}
        <div className="ap-fecha"><code>{pedido.codigo}</code><span>{fecha(pedido.fecha)} · Lima</span></div>
        {aviso && <p className="ap-exito" role="status"><CheckCircle2 size={18} />{aviso}</p>}
        {estado === 'pagado' && <Boleta codigo={codigo} prueba={pedido.cobro?.prueba} />}
        {estado === 'anterior' && <p>Pedido anterior disponible solo para consulta.</p>}
        {estado === 'anulado' && <section className="ap-anulacion">
          <h3>Motivo de la anulación</h3>
          <p>{pago?.motivo || 'No se registró el motivo.'}</p>
          {pago?.falta && <strong>Se registró una falta por reporte de pago falso.</strong>}
        </section>}
        <Entrega entrega={entrega} cliente={cliente} />
        {metodo === 'yape' && cuenta && <CuentaCliente cuenta={cuenta} cliente={cliente} abierto={gestionandoCuenta}
          cambiar={abrir => { setFallo(''); setAviso(''); setAccionCuenta(abrir ? accionDisponible : ''); }}
          ejecutar={ejecutar} ocupado={ocupado} bloqueado={!!error || !!limpiando} />}
        <section>
          <h3>Productos</h3>
          {pedido.items?.map((item, i) => <div className="ap-producto" key={item.idProducto || i}>
            <div>{item.nombre}<small>{item.cantidad} × {soles.format(item.precio)}{item.categoria && ' · ' + item.categoria}</small></div>
            <strong>{soles.format(item.subtotal)}</strong>
          </div>)}
          <div className="ap-total"><strong>Total</strong><strong>{soles.format(pedido.total)}</strong></div>
        </section>
        {(pedido.cobro?.titular || pago?.operacion || pago?.referencia || pago?.fecha) && <dl className="ap-datos">
          {pedido.cobro?.titular && <><dt>Titular de Yape</dt><dd>{pedido.cobro.titular}</dd></>}
          {pago?.operacion && <><dt>Operación informada</dt><dd>{pago.operacion}</dd></>}
          {pago?.referencia && <><dt>Referencia de pago</dt><dd>{pago.referencia}</dd></>}
          {pago?.fecha && <><dt>Fecha de registro</dt><dd>{fecha(pago.fecha)}</dd></>}
        </dl>}
        {pago?.captura && <VerFoto imagen={pago.captura} titulo="Captura de Yape" />}
        {['pagado', 'anulado'].includes(estado) && !gestionandoCuenta &&
          <LimpiarPedido pedido={pedido} ocupado={ocupado} ejecutar={ejecutar} opcion={limpiando}
            bloqueado={!!error || (limpiando === 'imagenes' && !pedido.tieneImagenes)}
            cambiar={valor => { setFallo(''); setAviso(''); setAccionCuenta(valor); }} />}
        {abierto && metodo === 'yape' && !gestionandoCuenta &&
          <GestionCobro key={[estado, metodo, pedido.total, pago?.operacion, cuenta?.faltas, cuenta?.restantes, cuenta?.bloqueada].join('-')} pedido={pedido}
            ejecutar={ejecutar} ocupado={ocupado} bloqueado={!!error} />}
      </>}
    </Ventana>
  );
}

function ConfigurarYape({ cerrar }) {
  const { datos, error, actualizar, aplicar } = useConsulta(pedidosService.config);
  const [imagen, setImagen] = useState(null);
  const [fallo, setFallo] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => () => {
    if (imagen) URL.revokeObjectURL(imagen.url);
  }, [imagen]);

  function elegir(e) {
    const archivo = e.target.files[0];
    setFallo('');
    setAviso('');
    if (!archivo) return setImagen(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(archivo.type) || !archivo.size || archivo.size > 2 * 1024 * 1024) {
      setImagen(null);
      e.target.value = '';
      setFallo('Selecciona una imagen PNG, JPG o WebP de hasta 2 MB.');
      return;
    }
    setImagen({ archivo, url: URL.createObjectURL(archivo) });
  }

  async function guardar(e) {
    e.preventDefault();
    if (ocupado || !imagen) return;
    const form = e.currentTarget;
    const titular = form.elements.titular.value.trim();
    if (titular.length < 3) return setFallo('Indica el nombre del titular de la cuenta.');
    setOcupado(true);
    setAviso('');
    setFallo('');
    const password = form.elements.password.value;
    form.elements.password.value = '';
    try {
      const configuracion = await pedidosService.guardarYape(imagen.archivo, titular, password);
      aplicar(configuracion);
      setImagen(null);
      form.reset();
      setAviso('QR guardado. Ya está disponible para tus clientes.');
    } catch (err) {
      setFallo(mensaje(err, 'No se pudo guardar el QR. Revisa la imagen y la contraseña.'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Ventana titulo="QR de Yape" cerrar={cerrar} ocupado={ocupado} aviso={aviso}>
      {error && <div role="alert">{error} <button onClick={actualizar}>Reintentar</button></div>}
      {!datos && !error && <p role="status">Consultando configuración…</p>}
      {datos && <>
        {datos.yape ? <div className="ap-qr">
          <img src={datos.yape.qr} alt="QR actual de Yape" />
          <div><h3>QR actual</h3><p>{datos.yape.titular}</p></div>
        </div> : <p>Aún no hay un QR configurado para Yape.</p>}
        {aviso && <p className="ap-exito" role="status"><CheckCircle2 size={18} />{aviso}</p>}
        <form key={datos.yape?.titular} className="ap-form" onSubmit={guardar}>
          <h3>{datos.yape ? 'Reemplazar el QR' : 'Configurar Yape personal'}</h3>
          <p>Sube tu QR personal de Yape sin monto fijo. Verifica el titular de la cuenta antes de guardar. El cambio se aplicará a los pedidos nuevos.</p>
          <label>Titular de la cuenta
            <input required name="titular" minLength={3} maxLength={90} defaultValue={datos.yape?.titular || ''} disabled={ocupado} />
          </label>
          <label>Imagen del QR
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={elegir} required disabled={ocupado} />
            <small>PNG, JPG o WebP de hasta 2 MB.</small>
          </label>
          {imagen && <div className="ap-qr">
            <img src={imagen.url} alt="Vista previa del nuevo QR" /><strong>Nuevo QR</strong>
          </div>}
          <ClaveAdmin />
          {fallo && <p role="alert">{fallo}</p>}
          <button className="ap-principal" disabled={!imagen || ocupado} type="submit">
            {ocupado ? 'Guardando…' : 'Guardar QR de Yape'}
          </button>
        </form>
      </>}
    </Ventana>
  );
}

export function AdminPedidos() {
  const [params, setParams] = useSearchParams();
  const codigo = params.get('codigo')?.trim().toLowerCase();
  const codigoValido = /^[a-f0-9]{32}$/.test(codigo);
  const [configurando, setConfigurando] = useState(false);
  const [eliminado, setEliminado] = useState('');
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [page, setPage] = useState(1);
  const consultar = useCallback((signal) => pedidosService.admin({ estado, q, page, signal }), [estado, q, page]);
  const { datos, error, actualizar } = useConsulta(consultar, 20000);

  useEffect(() => {
    window.addEventListener(AVISOS_PEDIDOS, actualizar);
    return () => window.removeEventListener(AVISOS_PEDIDOS, actualizar);
  }, [actualizar]);

  useEffect(() => {
    if (!eliminado) return;
    const reloj = setTimeout(() => setEliminado(''), 7000);
    return () => clearTimeout(reloj);
  }, [eliminado]);

  function alEliminar() {
    setEliminado(codigo.slice(-8).toUpperCase());
    setParams({}, { replace: true });
    if (datos?.pedidos.length === 1 && page > 1) setPage(page - 1);
  }

  function buscar(e) {
    e.preventDefault();
    setQ(texto.trim());
    setPage(1);
    actualizar();
  }

  return (
    <div className="ap-pedidos">
      <header className="ap-cabecera">
        <div><h1>Pedidos y cobros</h1><p>Consulta y confirma los pagos de Yape.</p></div>
        <div className="ap-acciones">
          <button type="button" onClick={actualizar}><RefreshCw size={16} /> Actualizar</button>
          <button type="button" className="ap-principal" onClick={() => setConfigurando(true)}><QrCode size={17} /> Configurar Yape</button>
        </div>
      </header>
      {eliminado && <p role="status" className="ap-notificacion ap-exito">
        <CheckCircle2 size={18} aria-hidden="true" />Pedido #{eliminado} eliminado para la tienda y el cliente.
      </p>}
      <section className="ap-bandeja" aria-label="Bandeja de pedidos">
        <div className="ap-barra">
          <form className="ap-busqueda" role="search" onSubmit={buscar}>
            <input type="search" placeholder="Buscar pedido" aria-label="Código, nombre o correo" title="Código, nombre o correo"
              value={texto} maxLength={100} onChange={(e) => {
                setTexto(e.target.value);
                if (!e.target.value) { setQ(''); setPage(1); }
              }} />
            <button type="submit" aria-label="Buscar"><Search size={17} /></button>
          </form>
          <small>Actualización automática · Hora de Lima</small>
        </div>
        <div className="ap-filtros" role="group" aria-label="Filtrar por estado">
          {Object.entries(filtros).map(([valor, etiqueta]) => <button key={valor} type="button"
            aria-pressed={estado === valor} onClick={() => { setEstado(valor); setPage(1); }}>
            {etiqueta}
          </button>)}
        </div>
        {error && <p className="ap-vacio" role="alert">{error}</p>}
        {!datos && !error && <p className="ap-vacio" role="status">Cargando pedidos…</p>}
        {datos && <>
          {datos.pedidos.length ? <table aria-label="Pedidos registrados">
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Método</th><th>Estado</th><th>Total</th><th>Detalle</th></tr></thead>
            <tbody>{datos.pedidos.map((p) => <tr key={p.codigo} className={p.sinLeer ? 'ap-sin-leer' : undefined}>
              <td>
                <div className="ap-codigo"><strong>#{p.codigo.slice(-8).toUpperCase()}</strong>
                  {p.sinLeer && <span className="ap-nuevo">{p.estado === 'revision' ? 'Pago reportado' : 'Nuevo'}</span>}
                </div>
                <small>{fecha(p.fecha)}</small>
              </td>
              <td><Cliente cliente={p.cliente} /></td>
              <td>{metodos[p.metodo] || '—'}{p.cobro?.prueba && <small className="ap-no-despachar">Prueba · No despachar</small>}</td>
              <td><Estado estado={p.estado} /></td>
              <td><strong>{soles.format(p.total)}</strong></td>
              <td><button type="button" aria-label={'Ver pedido ' + p.codigo.slice(-8)}
                onClick={() => setParams({ codigo: p.codigo }, { replace: true })}>Ver <ChevronRight size={15} /></button></td>
            </tr>)}</tbody>
          </table> : <div className="ap-vacio"><Inbox size={30} />No hay pedidos para esta consulta.</div>}
          <div className="ap-pie">
            <span>{datos.total} {datos.total === 1 ? 'pedido' : 'pedidos'}</span>
            {(datos.totalPages > 1 || page > 1) && <div className="ap-acciones">
              <button type="button" aria-label="Página anterior" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
              <span>{page} de {Math.max(page, datos.totalPages)}</span>
              <button type="button" aria-label="Página siguiente" disabled={page >= datos.totalPages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
            </div>}
          </div>
        </>}
      </section>
      {codigo && !codigoValido && <Ventana titulo="Código de pedido inválido" cerrar={() => setParams({}, { replace: true })}>
        <p role="alert">Revisa el enlace o busca el pedido por código, nombre o correo.</p>
      </Ventana>}
      {codigoValido && <Detalle key={codigo} codigo={codigo} cerrar={() => setParams({}, { replace: true })} actualizarLista={actualizar} eliminado={alEliminar} />}
      {configurando && <ConfigurarYape cerrar={() => setConfigurando(false)} />}
    </div>
  );
}
