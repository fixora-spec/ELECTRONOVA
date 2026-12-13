import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CircleX, Package, Smartphone } from 'lucide-react';
import { AVISOS_PEDIDOS, pedidosService } from '../../services/pedidos.service';
import PrecioProducto from '../atoms/PrecioProducto';
import './Carrito.css';
import './Compra.css';

const estados = {
  pendiente: 'Pendiente de pago',
  revision: 'En revisión',
  pagado: 'Pagado',
  anulado: 'Anulado',
  anterior: 'Archivado',
};

const formatoFecha = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

export function FechaPedido({ fecha }) {
  return <time dateTime={fecha}>{formatoFecha.format(new Date(fecha))}</time>;
}

export function EstadoPedido({ estado }) {
  return <span className={'ec-estado ' + estado}>{estados[estado] || 'Por verificar'}</span>;
}

export function MisPedidos() {
  const [pagina, setPagina] = useState(1);
  const [consulta, setConsulta] = useState(null);
  const [intento, setIntento] = useState(0);
  const actual = consulta?.pagina === pagina ? consulta : null;
  const datos = actual?.datos;

  useEffect(() => {
    const actualizar = () => {
      if (!document.hidden) setIntento((previo) => previo + 1);
    };
    window.addEventListener(AVISOS_PEDIDOS, actualizar);
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    window.addEventListener('online', actualizar);
    return () => {
      window.removeEventListener(AVISOS_PEDIDOS, actualizar);
      document.removeEventListener('visibilitychange', actualizar);
      window.removeEventListener('focus', actualizar);
      window.removeEventListener('online', actualizar);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    let espera;
    async function cargar() {
      if (document.hidden) return;
      try {
        const resultado = await pedidosService.mios({ page: pagina, signal });
        if (signal.aborted) return;
        if (pagina > resultado.totalPages && pagina > 1) {
          setPagina(Math.max(resultado.totalPages, 1));
          return;
        }
        setConsulta({ pagina, datos: resultado });
      } catch {
        if (!signal.aborted) setConsulta({ pagina, error: 'No se pudieron consultar tus pedidos.' });
      }
      if (!signal.aborted) espera = setTimeout(cargar, 20000);
    }
    cargar();
    return () => { controller.abort(); clearTimeout(espera); };
  }, [pagina, intento]);

  return (
    <main className="pedido-pagina ec-compra">
      <div className="pedido-contenedor ec-historial">
        <Link to="/productos" className="pedido-volver"><ArrowLeft size={16} /> Seguir comprando</Link>
        <div className="ec-titulo"><h1>Mis pedidos</h1>{datos && <span className="ec-numero">{datos.total}</span>}</div>
        {!actual ? <p role="status">Consultando tus pedidos…</p> : actual.error ? (
          <div className="ec-separar ec-error">
            <p role="alert">{actual.error}</p>
            <button className="ec-enlace" type="button" onClick={() => { setConsulta(null); setIntento(intento + 1); }}>Reintentar</button>
          </div>
        ) : !datos.pedidos.length ? (
          <section className="pedido-vacio">
            <Package size={44} />
            <h2>Todavía no tienes pedidos</h2>
            <Link className="pedido-boton" to="/productos">Explorar el catálogo <ArrowRight size={16} /></Link>
          </section>
        ) : (
          <>
            <div className="pedido-lista">
              {datos.pedidos.map((pedido) => {
                const yape = pedido.metodo === 'yape';
                return (
                  <Link key={pedido.codigo} className={'ec-tarjeta ec-fila' + (pedido.sinLeer ? ' ec-sin-leer' : '')}
                    data-estado={pedido.estado} to={'/pedido/' + encodeURIComponent(pedido.codigo)}>
                    <span className={yape ? 'ec-metodo yape' : 'ec-metodo'}>
                      {yape ? <Smartphone size={22} /> : <Package size={22} />}
                    </span>
                    <div className="ec-identificacion">
                      <div className="ec-id-pedido">
                        <strong>Pedido #{pedido.codigo.slice(-8).toUpperCase()}</strong>
                        {pedido.sinLeer && <span className="ec-nuevo">Sin leer</span>}
                      </div>
                      <span className="ec-nota"><FechaPedido fecha={pedido.fecha} />{yape && ' · Yape'}
                        {pedido.cobro?.prueba && ' · Prueba'}</span>
                    </div>
                    <EstadoPedido estado={pedido.estado} />
                    <PrecioProducto precio={pedido.total} className="ec-precio" />
                    <span className="ec-accion">{pedido.estado === 'pagado' ? 'Ver boleta' : 'Ver pedido'} <ChevronRight size={17} /></span>
                    {pedido.estado === 'anulado' && (
                      <div className="ec-motivo-fila">
                        <CircleX size={20} aria-hidden="true" />
                        <div>
                          <strong>Motivo de la anulación</strong>
                          <p>{pedido.pago?.motivo || 'Contacta con la tienda para conocer el motivo.'}</p>
                          {pedido.pago?.falta && <span>Se registró una falta de pago en tu cuenta.</span>}
                        </div>
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
            {datos.totalPages > 1 && (
              <nav aria-label="Páginas de mis pedidos" className="ec-paginas">
                <button type="button" aria-label="Anterior" className="ec-icono" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>
                  <ChevronLeft size={18} />
                </button>
                <span>{pagina} de {datos.totalPages}</span>
                <button type="button" aria-label="Siguiente" className="ec-icono" disabled={pagina >= datos.totalPages} onClick={() => setPagina(pagina + 1)}>
                  <ChevronRight size={18} />
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
