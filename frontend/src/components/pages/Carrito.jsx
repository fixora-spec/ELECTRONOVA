import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { useCarrito } from '../../hooks/useCarrito';
import { centimosDelPrecio, pedidosService } from '../../services/pedidos.service';
import ArticuloPedido from '../molecules/ArticuloPedido';
import PrecioProducto from '../atoms/PrecioProducto';
import './Carrito.css';

export function Carrito() {
  const { items, cantidadTotal, claveSolicitud, cambiarCantidad, actualizarPrecios, eliminar, vincularBoleta, completar } = useCarrito();
  const navigate = useNavigate();
  const ocupado = useRef(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const total = items.reduce((centavos, item) => centavos + centimosDelPrecio(item.precio) * item.cantidad, 0) / 100;

  async function crearBoleta() {
    if (ocupado.current || !items.length) return;
    ocupado.current = true;
    setProcesando(true);
    setError('');
    try {
      const pedido = await pedidosService.crearBorrador(claveSolicitud, items);
      if (pedido.notificacion === 'borrador' || pedido.envioEnCurso) {
        if (!vincularBoleta(claveSolicitud, pedido.codigo)) {
          setError('El carrito cambió mientras se preparaba la boleta. Revisa los productos y vuelve a intentarlo.');
          return;
        }
      } else {
        // Recupera una aceptación anterior aunque se haya interrumpido la respuesta.
        completar(claveSolicitud);
      }
      navigate(`/pedido/${encodeURIComponent(pedido.codigo)}`, {
        state: { descargarBoleta: pedido.codigo },
      });
    } catch (err) {
      const respuesta = err.response?.data;
      if (respuesta?.code === 'PRECIO_ACTUALIZADO' && Array.isArray(respuesta.precios)) {
        const cambios = actualizarPrecios(respuesta.precios);
        setError(`Se actualizaron los precios${cambios.length ? ` de ${cambios.join(', ')}` : ''}. Revisa el nuevo total y vuelve a generar la boleta.`);
      } else if (err.response?.status === 404) {
        setError('El servidor que está abierto usa una versión anterior. Reinicia el backend y el frontend desde la carpeta actualizada para crear tu boleta.');
      } else {
        setError(respuesta?.message || 'No pudimos preparar la boleta. Tu carrito sigue disponible para volver a intentarlo.');
      }
    } finally {
      ocupado.current = false;
      setProcesando(false);
    }
  }

  return (
    <main className="pedido-pagina">
      <div className="pedido-contenedor">
        <Link className="pedido-volver" to="/productos"><ArrowLeft size={16} /> Seguir comprando</Link>
        <h1>Mi carrito</h1>
        {items.length === 0 ? (
          <section className="pedido-vacio">
            <ShoppingCart size={44} aria-hidden="true" />
            <h2>Tu carrito está vacío</h2>
            <Link to="/productos" className="pedido-boton">Ver productos</Link>
          </section>
        ) : (
          <div className="pedido-columnas">
            <div className="pedido-lista">
              {items.map((item) => (
                <ArticuloPedido key={item.idProducto} item={item} acciones={(
                  <>
                    <div className="pedido-contador" role="group" aria-label={`Cantidad de ${item.nombre}`}>
                      <button type="button" disabled={procesando || item.cantidad <= 1}
                        aria-label={`Quitar una unidad de ${item.nombre}`}
                        onClick={() => cambiarCantidad(item.idProducto, item.cantidad - 1)}><Minus size={16} /></button>
                      <span aria-live="polite">{item.cantidad}</span>
                      <button type="button" disabled={procesando || item.cantidad >= 99}
                        aria-label={`Añadir una unidad de ${item.nombre}`}
                        onClick={() => cambiarCantidad(item.idProducto, item.cantidad + 1)}><Plus size={16} /></button>
                    </div>
                    <button type="button" className="pedido-quitar" disabled={procesando}
                      aria-label={`Eliminar ${item.nombre} del carrito`}
                      onClick={() => eliminar(item.idProducto)}><Trash2 size={15} /> Eliminar</button>
                  </>
                )} />
              ))}
            </div>
            <aside className="pedido-resumen">
              <h2>Resumen del pedido</h2>
              <p className="pedido-fila"><span>Unidades</span><strong>{cantidadTotal}</strong></p>
              <p className="pedido-total"><span>Total</span><PrecioProducto precio={total} className="pedido-importe" /></p>
              <p className="pedido-nota">Al crear la boleta podrás revisarla y se descargará una copia en PDF.</p>
              <button type="button" className="pedido-boton" disabled={procesando}
                onClick={crearBoleta}>{procesando ? 'Creando boleta…' : 'Crear boleta'}</button>
              {error && <p className="pedido-error" role="alert">{error}</p>}
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

export default Carrito;
