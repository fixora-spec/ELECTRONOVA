import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, BadgeCheck, CircleX, Clock3, Copy, Download, ExternalLink, MessageCircle,
  Package, QrCode, ReceiptText, RefreshCw, ShieldCheck, Store, Truck, UserRound, X,
} from 'lucide-react';
import { telefonoVisible, useWhatsApp } from '../../context/WhatsAppContext';
import { useDisponibilidadPedido } from '../../hooks/useDisponibilidadPedido';
import { useLeerPedido } from '../../hooks/useAvisosPedidos';
import { pedidosService } from '../../services/pedidos.service';
import ArticuloPedido from '../molecules/ArticuloPedido';
import FotoAdjunta from '../molecules/FotoAdjunta';
import VerFoto from '../molecules/VerFoto';
import PrecioProducto from '../atoms/PrecioProducto';
import { EstadoPedido, FechaPedido } from './MisPedidos';
import './Carrito.css';
import './Compra.css';

function Copiar({ texto, descripcion }) {
  const [aviso, setAviso] = useState('');
  const tiempo = useRef(null);
  useEffect(() => () => clearTimeout(tiempo.current), []);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(String(texto));
      setAviso('Copiado');
    } catch {
      setAviso('Selecciona y copia el valor');
    }
    clearTimeout(tiempo.current);
    tiempo.current = setTimeout(() => setAviso(''), 3000);
  }
  return (
    <button type="button" className="ec-enlace" onClick={copiar} aria-label={'Copiar ' + descripcion}>
      <Copy size={15} /> <span aria-live="polite">{aviso || 'Copiar'}</span>
    </button>
  );
}

function VisorBoleta({ codigo, cerrar, prueba, retirar }) {
  const modal = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    const ventana = modal.current;
    ventana.showModal();
    return () => ventana.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let url;
    pedidosService.pdf(codigo, controller.signal).then((archivo) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(archivo);
      setPdf({ url, nombre: archivo.name });
    }).catch(err => {
      if (controller.signal.aborted) return;
      if ([401, 403, 404].includes(err.response?.status)) retirar();
      else setPdf({ error: true });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [codigo, intento, retirar]);

  return (
    <dialog ref={modal} className="ec-dialogo ec-visor" aria-labelledby="ec-titulo-visor" onCancel={cerrar}>
      <header className="ec-cabecera">
        <div>
          <span className="ec-etiqueta">{prueba ? 'Pago de prueba' : 'Pago confirmado'}</span>
          <h2 id="ec-titulo-visor">Tu boleta de pedido</h2>
        </div>
        <button className="ec-icono" type="button" aria-label="Cerrar boleta" onClick={cerrar}><X size={20} /></button>
      </header>
      {!pdf ? <p role="status" className="ec-campos">Abriendo la boleta…</p> : pdf.error ? (
        <div className="ec-campos">
          <p role="alert">No se pudo abrir el PDF. El pago sigue registrado.</p>
          <button className="ec-secundario" type="button" onClick={() => { setPdf(null); setIntento(intento + 1); }}>Volver a intentar</button>
        </div>
      ) : (
        <>
          <div className="ec-herramientas">
            <a className="ec-secundario" href={pdf.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} /> Abrir PDF</a>
            <a className="pedido-boton" href={pdf.url} download={pdf.nombre}><Download size={17} /> Descargar PDF</a>
          </div>
          {navigator.pdfViewerEnabled !== false && <object type="application/pdf" data={pdf.url} aria-label="Vista previa de tu boleta">
            <p className="ec-campos">Usa «Abrir PDF» para consultar la boleta en tu dispositivo.</p>
          </object>}
        </>
      )}
    </dialog>
  );
}

function QrYape({ imagen, codigo }) {
  const [aviso, setAviso] = useState(false);
  const enlace = useRef(null);
  const nombre = 'Yape-ELECTRONOVA-' + codigo.slice(-8).replace(/[^a-f0-9]/gi, '').toUpperCase() + '.png';

  // Se conservan todos los píxeles del PNG del pedido, sin abrir un enlace externo.
  useEffect(() => {
    const boton = enlace.current;
    let url;
    try {
      const bytes = Uint8Array.from(atob(imagen.split(',')[1]), (c) => c.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      boton.href = url;
    } catch {
      // El propio PNG sigue disponible si el navegador no admite URLs de Blob.
      boton.href = imagen;
    }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [imagen]);

  return (
    <div className="ec-qr">
      <img src={imagen} alt="QR de Yape de la tienda" referrerPolicy="no-referrer" />
      <a ref={enlace} className="ec-descargar-qr" href={imagen}
        download={nombre} onClick={() => setAviso(true)}>
        <Download size={18} aria-hidden="true" /> Descargar QR de Yape
      </a>
      {aviso && <p className="ec-qr-ayuda" role="status">
        Busca el PNG en Descargas. En el celular también puedes mantener pulsada la imagen para guardarla.
      </p>}
    </div>
  );
}

function Yape({ pedido, ocupado, reportar }) {
  const { cobro, total } = pedido;
  const [operacion, setOperacion] = useState('');
  const [captura, setCaptura] = useState('');
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [validar, setValidar] = useState(false);
  const numero = operacion.trim();
  const errorReporte = !numero && !captura
    ? 'Ingresa el número de operación o adjunta la captura de Yape.'
    : numero && !/^[a-zA-Z0-9-]{5,40}$/.test(numero)
      ? 'Usa de 5 a 40 letras, números o guiones. Si solo envías la captura, borra el número.'
      : '';

  function enviar(evento) {
    evento.preventDefault();
    if (ocupado || procesandoFoto) return;
    if (errorReporte) {
      setValidar(true);
      evento.currentTarget.elements.operacion.focus();
      return;
    }
    reportar({ operacion: numero, captura });
  }

  if (!cobro?.titular || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/u.test(cobro.qr)) {
    return <p role="alert" className="ec-error">El QR de la tienda no está disponible. Espera a que se actualice el pedido antes de pagar.</p>;
  }
  return (
    <>
      <div className="ec-pago-grid">
        <QrYape codigo={pedido.codigo} imagen={cobro.qr} />
        <div className="ec-instrucciones">
          <h2>Paga con Yape</h2>
          <p className="ec-nota">Escanea el QR con Yape. Si estás en el mismo celular, descarga la imagen y selecciónala desde tu galería.</p>
          <div><span className="ec-etiqueta">Verifica el titular</span><strong className="ec-titular">{cobro.titular}</strong></div>
          <div>
            <span className="ec-etiqueta">Ingresa este importe en Yape</span>
            <div className="ec-separar">
              <PrecioProducto precio={total} className="ec-importe" />
              <Copiar texto={total.toFixed(2)} descripcion="importe" />
            </div>
          </div>
        </div>
      </div>
      <form className="ec-reporte" onSubmit={enviar} aria-labelledby="ec-reportar">
        <div>
          <h3 id="ec-reportar">¿Ya pagaste?</h3>
          <p className="ec-nota" id="ec-operacion">Escribe el número de operación, adjunta una captura de la constancia o envía ambos.</p>
        </div>
        <label className="ec-control">Número de operación
          <input name="operacion" placeholder="Figura en la constancia de Yape" maxLength={40}
            autoComplete="off" spellCheck={false} aria-invalid={Boolean(validar && errorReporte)}
            aria-describedby={validar && errorReporte ? 'ec-error-reporte' : 'ec-operacion'}
            value={operacion} onChange={(e) => setOperacion(e.target.value)} disabled={ocupado} />
        </label>
        <div className="ec-adjuntar">
          <FotoAdjunta etiqueta="Captura de Yape" valor={captura} onChange={setCaptura}
            limite={2} disabled={ocupado} onBusyChange={setProcesandoFoto} />
          <p className="ec-nota">La captura debe mostrar el importe, la fecha y el número de operación con claridad.</p>
        </div>
        {validar && errorReporte && <p className="ec-error" id="ec-error-reporte" role="alert">{errorReporte}</p>}
        <div className="ec-enviar-reporte">
          <p className="ec-ayuda"><ShieldCheck size={17} /> Nunca compartas tu clave ni tu código de aprobación.</p>
          <button type="submit" className="pedido-boton" disabled={ocupado || procesandoFoto}>
            {procesandoFoto ? 'Preparando captura…' : 'Reportar pago'}
          </button>
        </div>
      </form>
    </>
  );
}

function Resumen({ pedido }) {
  const { entrega, cliente, items, total } = pedido;
  const envio = entrega.tipo === 'envio';
  const mismaZona = entrega.distrito && entrega.provincia &&
    !entrega.distrito.localeCompare(entrega.provincia, 'es', { sensitivity: 'base' });
  return (
    <aside className="pedido-resumen">
      <h2><ReceiptText size={21} /> Tu pedido</h2>
      <div className="ec-dato">
        <span className="ec-etiqueta">Cliente</span>
        <strong>{cliente.nombre}</strong>
        <span className="ec-nota">{cliente.correo}</span>
        {!envio && <span className="ec-nota">{entrega.telefono}</span>}
      </div>
      <div className="ec-dato">
        <strong className="ec-inline">{envio ? <Truck size={18} /> : <Store size={18} />}{envio ? 'Envío a domicilio' : 'Recojo en tienda'}</strong>
        {envio && <>
          <span className="ec-nota">{entrega.direccion}</span>
          {(entrega.distrito || entrega.provincia) &&
            <span className="ec-nota">{[entrega.distrito, !mismaZona && entrega.provincia].filter(Boolean).join(', ')}</span>}
          {entrega.referencia && <p className="ec-nota"><strong>Referencia</strong> · {entrega.referencia}</p>}
          {entrega.fotoReferencia && <VerFoto imagen={entrega.fotoReferencia} titulo="Foto de referencia" />}
        </>}
      </div>
      {envio && <div className="ec-dato ec-contactos-envio">
        <span className="ec-etiqueta">Contactos de entrega</span>
        <p><strong>{entrega.nombreContacto || cliente.nombre}</strong><span>{entrega.telefono}</span></p>
        {entrega.contactos?.map(({ nombre, telefono }) => (
          <p key={telefono}><span>{nombre}</span><span>{telefono}</span></p>
        ))}
      </div>}
      {pedido.metodo === 'yape' && <p className="pedido-fila"><span>Pago</span><strong>Yape</strong></p>}
      <p className="pedido-fila"><span>Unidades</span><strong>{items.reduce((n, item) => n + item.cantidad, 0)}</strong></p>
      <p className="pedido-total"><span>Total</span><PrecioProducto precio={total} className="pedido-importe" /></p>
      <div className="ec-dato"><span className="ec-etiqueta">Código del pedido</span><code>{pedido.codigo}</code>
        <Copiar texto={pedido.codigo} descripcion="código de pedido" />
      </div>
    </aside>
  );
}

function Anulacion({ pago }) {
  return (
    <div className="ec-anulacion">
      <div role="alert">
        <h2><CircleX size={31} aria-hidden="true" /> Pedido anulado</h2>
        <div className="ec-motivo">
          <h3>Motivo de la anulación</h3>
          <p>{pago?.motivo || 'La tienda no registró un motivo. Contáctanos para revisar tu pedido.'}</p>
        </div>
      </div>
      {pago?.falta && (
        <div className="ec-falta">
          <strong>Se registró una falta de pago en tu cuenta.</strong>
          <button type="button" className="ec-enlace"
            onClick={() => window.dispatchEvent(new Event('electronova:abrir-perfil'))}>
            <UserRound size={16} /> Ver mis oportunidades
          </button>
        </div>
      )}
      <p className="ec-nota">No pagues este pedido. Si ya realizaste la transferencia o quieres aclarar el motivo, comunícate con la tienda.</p>
      <Link to="/contacto" className="ec-secundario"><MessageCircle size={18} /> Contactar con la tienda</Link>
    </div>
  );
}

function Seguimiento({ codigo }) {
  const [pedido, setPedido] = useState(null);
  const [retirado, setRetirado] = useState(false);
  useLeerPedido(pedido);
  const [visor, setVisor] = useState(false);
  const [error, setError] = useState('');
  const [errorConsulta, setErrorConsulta] = useState('');
  const [actualizando, setActualizando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [intento, setIntento] = useState(0);
  const ocupado = useRef(false);
  const consulta = useRef(null);
  const panel = useRef(null);
  const { pedidos: telefono } = useWhatsApp();
  const pagado = pedido?.estado === 'pagado';
  const anulado = pedido?.estado === 'anulado';
  const archivado = Boolean(pedido) && (pedido.estado === 'anterior' || pedido.metodo !== 'yape');
  const finalizado = pagado || anulado || archivado;
  const prueba = pedido?.cobro?.prueba;
  const mensaje = 'Hola, ELECTRONOVA. Quisiera coordinar la entrega de mi pedido #' + codigo.slice(-8).toUpperCase() + '.';

  const retirar = useCallback(() => {
    setPedido(null);
    setVisor(false);
    setRetirado(true);
    setErrorConsulta('Este pedido ya no está disponible. Vuelve a Mis pedidos para consultar los demás.');
  }, []);

  useDisponibilidadPedido(finalizado ? codigo : null, retirar, estado => {
    const sinFalta = estado.falta === false && pedido?.pago?.falta;
    const sinFotos = estado.tieneImagenes === false && pedido?.tieneImagenes;
    if (!sinFalta && !sinFotos) return;
    const pago = sinFalta ? { ...pedido.pago, falta: false } : pedido.pago;
    // La falta y los adjuntos pueden retirarse en la misma actualización.
    setPedido(sinFotos ? {
      ...pedido, tieneImagenes: false,
      entrega: { ...pedido.entrega, fotoReferencia: undefined },
      pago: { ...pago, captura: undefined },
      cobro: { ...pedido.cobro, qr: undefined },
      items: pedido.items.map(item => ({ ...item, imagenPrincipal: undefined })),
    } : { ...pedido, pago });
  });

  // El estado puede cambiar mientras el cliente está al final del formulario.
  useEffect(() => {
    if (!['revision', 'anulado'].includes(pedido?.estado)) return;
    if (panel.current?.getBoundingClientRect().top < 78) panel.current.scrollIntoView({ block: 'start' });
  }, [pedido?.estado]);

  useEffect(() => {
    if (finalizado || retirado) return;
    let activo = true;
    let timer;
    // Solo la respuesta de la API puede cambiar el estado a pagado.
    async function consultar() {
      if (!activo) return;
      clearTimeout(timer);
      if (!document.hidden && !ocupado.current && !consulta.current) {
        const controller = new AbortController();
        consulta.current = controller;
        try {
          const datos = await pedidosService.obtener(codigo, controller.signal);
          if (activo && !controller.signal.aborted) {
            setPedido(datos);
            setErrorConsulta('');
            if (datos.estado === 'pagado') setVisor(true);
          }
        } catch (err) {
          if (activo && !controller.signal.aborted) {
            if ([401, 403, 404].includes(err.response?.status)) return retirar();
            setErrorConsulta(err.response?.data?.message || 'No se pudo consultar el estado del pedido.');
          }
        } finally {
          if (consulta.current === controller) consulta.current = null;
        }
      }
      if (activo) {
        clearTimeout(timer);
        timer = setTimeout(consultar, 8000);
      }
    }
    consultar();
    document.addEventListener('visibilitychange', consultar);
    return () => {
      activo = false;
      clearTimeout(timer);
      consulta.current?.abort();
      consulta.current = null;
      document.removeEventListener('visibilitychange', consultar);
    };
  }, [codigo, intento, finalizado, retirado, retirar]);

  async function actualizar(reporte) {
    if (ocupado.current || finalizado) return;
    ocupado.current = true;
    consulta.current?.abort();
    setActualizando(true);
    setError('');
    setAviso('');
    try {
      const datos = reporte ? await pedidosService.reportar(codigo, reporte.operacion, reporte.captura)
        : await pedidosService.obtener(codigo);
      setPedido(datos);
      setErrorConsulta('');
      if (datos.estado === 'pagado') setVisor(true);
      else if (!reporte && datos.estado !== 'anulado') setAviso('Aún no se ha confirmado el pago. Si ya pagaste, no repitas el pago.');
    } catch (err) {
      if ([401, 403, 404].includes(err.response?.status)) return retirar();
      setError(err.response?.data?.message || 'No pudimos verificar el estado. Si ya pagaste, no vuelvas a enviar dinero.');
    } finally {
      ocupado.current = false;
      setActualizando(false);
    }
  }

  return (
    <main className="pedido-pagina ec-compra">
      <div className="pedido-contenedor">
        <Link to="/mis-pedidos" className="pedido-volver"><ArrowLeft size={16} /> Mis pedidos</Link>
        {!finalizado && errorConsulta && (
          <div className="ec-separar ec-error">
            <p role="alert">{errorConsulta}</p>
            {!retirado && <button className="ec-enlace" type="button" onClick={() => setIntento(intento + 1)}>Reintentar</button>}
          </div>
        )}
        {!pedido ? (!errorConsulta && <p role="status" className="ec-campos">Consultando tu pedido…</p>) : (
          <>
            <div className="ec-cabecera-pedido ec-separar">
              <div>
                <h1>Pedido #{codigo.slice(-8).toUpperCase()}</h1>
                <p className="ec-nota"><FechaPedido fecha={pedido.fecha} /> · Hora de Lima</p>
              </div>
              <div role="status"><EstadoPedido estado={pedido.estado} /></div>
            </div>
            {prueba && <p className="ec-prueba" role="alert">Pedido de prueba. No envíes dinero real.</p>}
            <div className="pedido-columnas ec-seguimiento">
              <section className="ec-tarjeta ec-pago" ref={panel}>
                {pagado ? (
                  <div className="ec-resultado ec-aprobacion">
                    <BadgeCheck size={43} />
                    <h2>{prueba ? 'Pago de prueba confirmado' : 'Pago confirmado'}</h2>
                    <p className="ec-nota">Tu boleta está disponible en Mis pedidos. La tienda tiene el mismo documento.</p>
                    <div className="ec-herramientas">
                      <button className="pedido-boton" type="button" onClick={() => setVisor(true)}><ReceiptText size={18} /> Ver boleta</button>
                      {!prueba && telefono && <a className="ec-secundario" href={'https://wa.me/' + telefono + '?text=' + encodeURIComponent(mensaje)}
                        target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />
                        <span>Coordinar por WhatsApp<br />{telefonoVisible(telefono)}</span></a>}
                    </div>
                  </div>
                ) : archivado ? (
                  <div className="ec-resultado">
                    <Package size={42} />
                    <h2>Pedido archivado</h2>
                    <p className="ec-nota">Este pedido está disponible solo para consulta. Si ya pagaste, comunícate con la tienda.</p>
                    <Link to="/contacto" className="ec-secundario">Contactar con la tienda</Link>
                  </div>
                ) : anulado ? (
                  <Anulacion pago={pedido.pago} />
                ) : (
                  <>
                    {pedido.estado === 'revision' ? (
                      <div className="ec-resultado">
                        <Clock3 size={43} />
                        <h2>Estamos revisando el pago</h2>
                        <p className="ec-nota">La tienda comprobará el abono en Yape. No vuelvas a pagar. Puedes volver a esta pantalla desde Mis pedidos.</p>
                      </div>
                    ) : (
                      <>
                        <div className="ec-barra-pago">
                          <span className="ec-inline"><QrCode size={20} /> Total a pagar</span>
                          <PrecioProducto precio={pedido.total} className="ec-importe" />
                        </div>
                        <Yape pedido={pedido} ocupado={actualizando} reportar={actualizar} />
                      </>
                    )}
                    {error && <p className="ec-error" role="alert">{error}</p>}
                    {aviso && <p className="ec-nota" role="status">{aviso}</p>}
                  </>
                )}
                {(pedido.pago?.captura || pedido.pago?.operacion) && (
                  <section className="ec-reporte-enviado">
                    <h3>Tu reporte de pago</h3>
                    {pedido.pago.operacion && <p className="ec-nota">Operación <strong>{pedido.pago.operacion}</strong></p>}
                    {pedido.pago.captura && <VerFoto imagen={pedido.pago.captura} titulo="Captura de Yape" />}
                  </section>
                )}
                {!finalizado && (
                  <div className="ec-estado-pago">
                    <p className="ec-nota">La boleta se abrirá al confirmar el pago.</p>
                    <button className="ec-secundario" type="button" disabled={actualizando} onClick={() => actualizar()}>
                      <RefreshCw size={16} /> {actualizando ? 'Consultando…' : 'Actualizar estado'}
                    </button>
                  </div>
                )}
              </section>
              <Resumen pedido={pedido} />
              <section className="pedido-lista">
                <h2 className="ec-inline ec-subtitulo"><Package size={20} /> Productos del pedido</h2>
                {pedido.items.map((item) => <ArticuloPedido key={item.idProducto} item={item} />)}
              </section>
            </div>
            {pagado && visor && <VisorBoleta codigo={codigo} prueba={prueba} retirar={retirar} cerrar={() => setVisor(false)} />}
          </>
        )}
      </div>
    </main>
  );
}

export function Pedido() {
  const { codigo } = useParams();
  return <Seguimiento key={codigo} codigo={codigo} />;
}

export default Pedido;
