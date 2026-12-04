import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import { useCarrito } from '../../hooks/useCarrito';
import { useWhatsApp } from '../../context/WhatsAppContext';
import numerosPublicos from '../../config/whatsapp.publico.json';
import { pedidosService } from '../../services/pedidos.service';
import ArticuloPedido from '../molecules/ArticuloPedido';
import PrecioProducto from '../atoms/PrecioProducto';
import './Carrito.css';

const estados = {
  enviado: 'WhatsApp aceptó el documento PDF para su envío a ELECTRONOVA.',
  pendiente: 'La confirmación del envío del PDF está pendiente. Puedes consultar el estado aquí.',
  fallido: 'El PDF sigue disponible para enviarlo desde tu WhatsApp.',
};

function notaDescarga(pdf, envioRegistrado, descargaIniciada) {
  if (pdf?.error) return 'Vuelve a cargar el PDF para descargar tu boleta.';
  if (!pdf?.url) return 'Preparando tu boleta en PDF…';
  if (envioRegistrado) return 'Puedes hablar con ELECTRONOVA si tienes alguna consulta sobre este pedido.';
  if (descargaIniciada) return 'Se inició la descarga de tu boleta. Para hacer tu pedido, adjunta el PDF como documento en nuestro chat.';
  return 'Tu boleta está lista. Al abrir nuestro chat se descargará el PDF para que puedas adjuntarlo como documento.';
}

export function Pedido() {
  const { codigo } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { pedidos: numeroConfigurado } = useWhatsApp();
  const numero = /^[1-9]\d{7,14}$/.test(numeroConfigurado || '') ? numeroConfigurado : numerosPublicos.pedidos;
  const movil = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const chat = movil ? `https://wa.me/${numero}` : `https://web.whatsapp.com/send?phone=${numero}`;
  const { codigoBoleta, claveSolicitud, completar } = useCarrito();
  const pantalla = useRef(null);
  const ocupado = useRef(false);
  const enlaceDescarga = useRef(null);
  const ultimaDescarga = useRef(null);
  const [consulta, setConsulta] = useState(null);
  const [documento, setDocumento] = useState(null);
  const [intento, setIntento] = useState(0);
  const [codigoAnteriorAbierto, setCodigoAnteriorAbierto] = useState(null);
  const [descargaSolicitada, setDescargaSolicitada] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [descargaLocal, setDescargaLocal] = useState(null);
  const [errorAccion, setErrorAccion] = useState('');

  useEffect(() => {
    if (location.state?.descargarBoleta === codigo) {
      setDescargaSolicitada(codigo);
      // Consumir la intención del clic evita que Atrás o F5 repitan la descarga.
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [codigo, location.pathname, location.state, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    pantalla.current = codigo;
    pedidosService.obtener(codigo, controller.signal).then((datos) => {
      if (!controller.signal.aborted) setConsulta({ codigo, intento, datos });
    }).catch((err) => {
      if (controller.signal.aborted) return;
      const error = err.response?.status === 404
        ? 'No encontramos una boleta con este código.' : 'No se pudo cargar la información del pedido.';
      setConsulta({ codigo, intento, error });
    });
    return () => {
      pantalla.current = null;
      controller.abort();
    };
  }, [codigo, intento]);

  const actual = consulta?.codigo === codigo && consulta.intento === intento ? consulta : null;
  const pedido = actual?.datos;
  const esperaCrearBoleta = pedido?.boletaAnterior && codigoAnteriorAbierto !== codigo;
  const cargarPdf = Boolean(pedido && !esperaCrearBoleta);

  useEffect(() => {
    // Recupera la confirmación si la pestaña se cerró antes de recibir el resultado.
    if (codigoBoleta === codigo && !pedido?.envioEnCurso && ['enviado', 'pendiente'].includes(pedido?.notificacion)) {
      completar(claveSolicitud);
    }
  }, [codigo, codigoBoleta, pedido, claveSolicitud, completar]);

  useEffect(() => {
    if (!cargarPdf) return;
    const controller = new AbortController();
    let urlLocal;
    pedidosService.pdf(codigo, controller.signal).then((archivo) => {
      if (controller.signal.aborted) return;
      urlLocal = URL.createObjectURL(archivo);
      setDocumento({ codigo, intento, archivo, url: urlLocal });
    }).catch(() => {
      if (!controller.signal.aborted) setDocumento({ codigo, intento, error: 'No se pudo cargar el PDF de tu boleta.' });
    });

    return () => {
      controller.abort();
      if (urlLocal) URL.revokeObjectURL(urlLocal);
    };
  }, [codigo, intento, cargarPdf]);

  const pdf = documento?.codigo === codigo && documento.intento === intento ? documento : null;
  useEffect(() => {
    if (descargaSolicitada !== codigo || !pdf?.url || !enlaceDescarga.current) return;
    setDescargaSolicitada(null);
    if (ultimaDescarga.current !== pdf.url) enlaceDescarga.current.click();
  }, [codigo, descargaSolicitada, pdf?.url]);

  const enRevision = pedido?.notificacion === 'borrador';
  const puedeAceptar = enRevision && codigoBoleta === codigo;
  const envioDisponible = pedido?.modoEnvio === 'empresa';
  const envioRegistrado = ['enviado', 'pendiente'].includes(pedido?.notificacion);
  const sinVisor = navigator.pdfViewerEnabled === false;
  const mostrarDetalle = sinVisor || window.matchMedia?.('(max-width: 800px)')?.matches;

  function recargar() {
    setErrorAccion('');
    setIntento((anterior) => anterior + 1);
  }

  function descargarCopia() {
    if (pdf?.url && ultimaDescarga.current !== pdf.url) enlaceDescarga.current?.click();
  }

  async function enviarPdf() {
    if (ocupado.current || !puedeAceptar || !envioDisponible || !pdf?.archivo) return;
    ocupado.current = true;
    setEnviando(true);
    setErrorAccion('');
    try {
      descargarCopia();
      const confirmado = await pedidosService.enviarPdf(codigo, claveSolicitud);
      if (!['enviado', 'pendiente'].includes(confirmado?.notificacion) || confirmado.codigo !== codigo) {
        throw new Error('Respuesta de envío no reconocida');
      }
      completar(claveSolicitud);
      if (pantalla.current === codigo) setConsulta({ codigo, intento, datos: confirmado });
    } catch (err) {
      if (pantalla.current !== codigo) return;
      const respuesta = err.response?.data;
      if (respuesta?.code === 'WHATSAPP_PDF_NO_CONFIGURADO') {
        setConsulta({ codigo, intento, datos: { ...pedido, modoEnvio: 'manual' } });
        setErrorAccion('Puedes enviar tu boleta como documento desde el chat de ELECTRONOVA.');
        return;
      }
      setErrorAccion('No pudimos confirmar el envío del PDF. Puedes consultar su estado o hablar con ELECTRONOVA.');
    } finally {
      ocupado.current = false;
      if (pantalla.current === codigo) setEnviando(false);
    }
  }

  return (
    <main className="pedido-pagina">
      <div className="pedido-contenedor">
        <Link className="pedido-volver" to={codigoBoleta === codigo ? '/carrito' : '/productos'}>
          <ArrowLeft size={16} /> {codigoBoleta === codigo ? 'Volver al carrito' : 'Volver al catálogo'}
        </Link>
        <h1>{esperaCrearBoleta ? 'Detalle del pedido' : puedeAceptar ? 'Revisa tu boleta' : 'Boleta de pedido'}</h1>
        {!actual ? <p role="status">Cargando boleta…</p> : actual.error ? (
          <section className="pedido-vacio">
            <p role="alert">{actual.error}</p>
            <button className="pedido-boton" type="button" onClick={recargar}>Volver a intentar</button>
          </section>
        ) : (
          <>
            <div className="pedido-comprobante">
              <div><span>Código del pedido</span><strong>{codigo}</strong></div>
              {pedido.fecha && <time dateTime={pedido.fecha}>{new Date(pedido.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</time>}
            </div>
            <div className="pedido-columnas">
              <div className="boleta-documento">
                {!esperaCrearBoleta && <section className="boleta-visor" aria-label="Vista previa de la boleta en PDF">
                  <div className="boleta-barra">
                    <h2>Boleta en PDF</h2>
                    {pdf?.url && <div className="boleta-enlaces">
                      <a href={pdf.url} target="_blank" rel="noopener noreferrer">Abrir PDF <ExternalLink size={15} /></a>
                      <a ref={enlaceDescarga} href={pdf.url} download={pdf.archivo.name}
                        onClick={() => { ultimaDescarga.current = pdf.url; setDescargaLocal(codigo); }}><Download size={15} /> Descargar PDF</a>
                    </div>}
                  </div>
                  {pdf?.url ? (
                    !sinVisor && <object type="application/pdf" data={pdf.url} aria-label="Boleta de ELECTRONOVA">
                      <p>Usa «Abrir PDF» para ver el documento completo.</p>
                    </object>
                  ) : pdf?.error ? (
                    <div className="boleta-carga"><p role="alert">{pdf.error}</p>
                      <button className="pedido-volver" type="button" onClick={recargar}>Volver a cargar el PDF</button>
                    </div>
                  ) : <p className="boleta-carga" role="status">Cargando el documento PDF…</p>}
                </section>}
                <details className="boleta-productos" open={esperaCrearBoleta || mostrarDetalle || undefined}>
                  <summary>Detalle de los productos ({pedido.items.length})</summary>
                  <div className="pedido-lista">
                    {pedido.items.map((item) => <ArticuloPedido key={item.idProducto} item={item} />)}
                  </div>
                </details>
              </div>
              <aside className="pedido-resumen">
                <h2>{enRevision || esperaCrearBoleta ? 'Resumen del pedido' : 'Pedido aceptado'}</h2>
                <p className="pedido-fila"><span>Unidades</span><strong>{pedido.items.reduce((cantidad, item) => cantidad + item.cantidad, 0)}</strong></p>
                <p className="pedido-total"><span>Total</span><PrecioProducto precio={pedido.total} className="pedido-importe" /></p>
                {esperaCrearBoleta ? <>
                  <p className="pedido-nota">Crea la boleta en PDF con los datos de este pedido para revisarla.</p>
                  <button type="button" className="pedido-boton" onClick={() => {
                    setCodigoAnteriorAbierto(codigo);
                    setDescargaSolicitada(codigo);
                  }}>Crear boleta</button>
                </> : <>
                  {estados[pedido.notificacion] && <p className="pedido-nota" role="status">{estados[pedido.notificacion]}</p>}
                  {enRevision && !puedeAceptar && <p className="pedido-nota">Esta boleta está pendiente de aceptación.</p>}
                  {(puedeAceptar || !enRevision) && <>
                    <p className="pedido-nota" role="status">{notaDescarga(pdf, envioRegistrado, descargaLocal === codigo)}</p>
                    {pdf?.url && <a className="pedido-boton" href={chat} onClick={envioRegistrado ? undefined : descargarCopia}>
                      Hablar por WhatsApp <ExternalLink size={15} />
                    </a>}
                  </>}
                  {puedeAceptar && <>
                    {envioDisponible && <button className="boleta-editar" type="button" disabled={enviando || !pdf?.url} onClick={enviarPdf}>
                      {enviando ? 'Enviando PDF…' : 'Enviar PDF a la empresa'}
                    </button>}
                    <Link className="boleta-editar" to="/carrito">Volver y editar el carrito</Link>
                  </>}
                  {pedido.notificacion === 'pendiente' && <button className="boleta-editar" type="button" onClick={recargar}>Actualizar estado</button>}
                </>}
                {errorAccion && <>
                  <p className="pedido-error" role="alert">{errorAccion}</p>
                  <button className="boleta-editar" type="button" onClick={recargar}>Consultar estado de la boleta</button>
                </>}
              </aside>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export default Pedido;
