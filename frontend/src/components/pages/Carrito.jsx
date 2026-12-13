import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Minus, Plus, ReceiptText, ShieldCheck, ShoppingCart,
  Smartphone, Store, Trash2, Truck, X,
} from 'lucide-react';
import { useCarrito } from '../../hooks/useCarrito';
import { useAuth } from '../../hooks/useAuth';
import DatosEntrega from '../molecules/DatosEntrega';
import { centimosDelPrecio, pedidosService } from '../../services/pedidos.service';
import ArticuloPedido from '../molecules/ArticuloPedido';
import PrecioProducto from '../atoms/PrecioProducto';
import './Carrito.css';
import './Compra.css';

function prepararEntrega(form, datos) {
  const { tipo } = datos;
  const valor = nombre => form.elements.namedItem(nombre).value.trim();
  const telefono = valor('telefono');
  // Los datos del envío se conservan en el borrador, pero nunca se envían para un recojo.
  if (tipo === 'recojo') return { tipo, telefono };

  function corregir(nombre, mensaje) {
    const campo = form.elements.namedItem(nombre);
    campo.setCustomValidity(mensaje);
    campo.reportValidity();
    campo.setCustomValidity('');
    return null;
  }

  const textoValido = texto => texto.length >= 2 && /\p{L}/u.test(texto);
  const nombreContacto = valor('nombreContacto');
  if (!textoValido(nombreContacto)) return corregir('nombreContacto', 'Indica el nombre de quien recibirá el pedido.');
  const contactos = [];
  const numeros = new Set([telefono]);
  for (let i = 2; i < datos.contactos.length + 2; i++) {
    const nombre = valor('nombreContacto' + i);
    const movil = valor('telefono' + i);
    if (!nombre && !movil) continue;
    if (!textoValido(nombre)) return corregir('nombreContacto' + i, 'Indica quién contestará este celular.');
    if (numeros.has(movil)) return corregir('telefono' + i, 'Usa un celular distinto para cada contacto.');
    numeros.add(movil);
    contactos.push({ nombre, telefono: movil });
  }
  const direccion = valor('direccion');
  const distrito = valor('distrito');
  const provincia = valor('provincia');
  if (direccion.length < 5) return corregir('direccion', 'Indica la calle y el número de la dirección.');
  if (!textoValido(distrito)) return corregir('distrito', 'Escribe el distrito de entrega.');
  if (provincia && !textoValido(provincia)) return corregir('provincia', 'Indica la provincia o deja el campo en blanco.');
  return {
    tipo, telefono, nombreContacto, contactos, direccion, distrito, provincia,
    referencia: valor('referencia'), fotoReferencia: datos.fotoReferencia,
  };
}

function Pago({ items, total, clave, cerrar, avisar, datos, setDatos }) {
  const { actualizarPrecios, completar } = useCarrito();
  const navigate = useNavigate();
  const modal = useRef(null);
  const ocupado = useRef(false);
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const { tipo } = datos;
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [procesando, setProcesando] = useState(false);

  function cambiar(campos) {
    setDatos(previo => ({ ...previo, ...campos }));
    setError('');
  }

  const admiteYape = total > 0 && total <= 500;
  const disponible = Boolean(config?.yape) && admiteYape;

  useEffect(() => {
    const ventana = modal.current;
    ventana.showModal();
    let activo = true;
    pedidosService.config().then((datos) => {
      if (activo) setConfig(datos);
    }).catch(() => {
      if (activo) setError('No se pudo consultar la disponibilidad de Yape. Cierra la ventana y vuelve a intentarlo.');
    });
    return () => { activo = false; ventana.close(); };
  }, []);

  async function hacerPedido(evento) {
    evento.preventDefault();
    if (ocupado.current || !disponible || procesandoFoto) return;
    const entrega = prepararEntrega(evento.currentTarget, datos);
    if (!entrega) return;
    ocupado.current = true;
    setProcesando(true);
    setError('');
    try {
      const pedido = await pedidosService.crear(clave, items, 'yape', entrega);
      completar(clave);
      if (modal.current) navigate('/pedido/' + encodeURIComponent(pedido.codigo));
    } catch (err) {
      if (!modal.current) return;
      const respuesta = err.response?.data;
      if (respuesta?.code === 'PRECIO_ACTUALIZADO' && Array.isArray(respuesta.precios)) {
        const cambios = actualizarPrecios(respuesta.precios);
        avisar('Actualizamos los precios' + (cambios.length ? ' de ' + cambios.join(', ') : '') + '. Revisa el nuevo total antes de continuar.');
        cerrar();
      } else {
        setError(respuesta?.message || 'No pudimos confirmar la solicitud. Revisa Mis pedidos antes de intentarlo otra vez.');
      }
    } finally {
      ocupado.current = false;
      setProcesando(false);
    }
  }

  return (
    <dialog ref={modal} className="ec-dialogo ec-pago-entrega" aria-labelledby="ec-elegir" onCancel={(e) => {
      e.preventDefault();
      if (!ocupado.current) cerrar();
    }}>
      <header className="ec-cabecera">
        <div><span className="ec-etiqueta">Hacer pedido</span><h2 id="ec-elegir">Pago y entrega</h2></div>
        <button type="button" className="ec-icono" onClick={cerrar} disabled={procesando} aria-label="Volver al carrito"><X size={19} /></button>
      </header>
      <form onSubmit={hacerPedido}>
        {config ? (
          <div className="ec-campos">
            <div className="ec-pago-yape">
              <span className="ec-metodo yape"><Smartphone size={24} aria-hidden="true" /></span>
              <span><strong>Yape</strong><small>{!config.yape ? 'La tienda aún no ha activado su QR.'
                : !admiteYape ? 'Hasta S/ 500 por operación.'
                : 'Al confirmar el pedido, escanea el QR y reporta tu operación.'}</small></span>
            </div>
            {!disponible && <p className="ec-error" role="status">
              {config.yape ? 'Ajusta el total del carrito o ' : 'Para recibir ayuda, '}
              <Link className="ec-enlace" to="/contacto">consulta con la tienda</Link> antes de pagar.</p>}
            <fieldset disabled={procesando || procesandoFoto}>
              <legend>¿Cómo recibirás el pedido?</legend>
              <div className="ec-entrega">
                <label className="ec-opcion"><Store size={19} /> Recojo en tienda
                  <input type="radio" name="entrega" value="recojo" checked={tipo === 'recojo'} onChange={() => cambiar({ tipo: 'recojo' })} />
                </label>
                <label className="ec-opcion"><Truck size={19} /> Envío a domicilio
                  <input type="radio" name="entrega" value="envio" checked={tipo === 'envio'} onChange={() => cambiar({ tipo: 'envio' })} />
                </label>
              </div>
            </fieldset>
            <DatosEntrega datos={datos} cambiar={cambiar} ocupado={procesando} alLeerFoto={setProcesandoFoto} />
          </div>
        ) : !error && <p role="status" className="ec-campos">Consultando la disponibilidad de Yape…</p>}
        <div className="ec-pie">
          <p className="pedido-total"><span>Total del pedido</span><PrecioProducto className="pedido-importe" precio={total} /></p>
          {error && <p role="alert" className="ec-error">{error}</p>}
          <button type="submit" className="pedido-boton" disabled={!disponible || procesando || procesandoFoto}>
            {procesando ? 'Registrando pedido…' : procesandoFoto ? 'Preparando foto…' : 'Confirmar pedido'} <ArrowRight size={18} />
          </button>
          <p className="ec-ayuda"><ShieldCheck size={17} /> Este paso registra el pedido. El pago se realiza después.</p>
        </div>
      </form>
    </dialog>
  );
}

export function Carrito() {
  const { items, cantidadTotal, claveSolicitud, cambiarCantidad, eliminar } = useCarrito();
  const { user } = useAuth();
  // Solo en memoria mientras el cliente permanezca en el carrito.
  const [borrador, setBorrador] = useState({
    tipo: 'recojo', telefono: '', contactos: [], direccion: '', distrito: '',
    provincia: '', referencia: '', fotoReferencia: '',
  });
  const nombreCuenta = [user?.nombres, user?.apellidos].filter(Boolean).join(' ') || user?.nombre || '';
  const [solicitud, setSolicitud] = useState(null);
  const [error, setError] = useState('');
  const total = items.reduce((suma, item) => suma + centimosDelPrecio(item.precio) * item.cantidad, 0) / 100;

  return (
    <main className="pedido-pagina ec-compra">
      <div className="pedido-contenedor">
        <div className="ec-separar">
          <Link className="pedido-volver" to="/productos"><ArrowLeft size={16} /> Seguir comprando</Link>
          <Link className="ec-enlace" to="/mis-pedidos"><ReceiptText size={17} /> Mis pedidos</Link>
        </div>
        <div className="ec-titulo">
          <h1>Mi carrito</h1>
          {!!items.length && <span className="ec-numero">{cantidadTotal} {cantidadTotal === 1 ? 'unidad' : 'unidades'}</span>}
        </div>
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
                      <button type="button" disabled={item.cantidad <= 1}
                        aria-label={`Quitar una unidad de ${item.nombre}`}
                        onClick={() => cambiarCantidad(item.idProducto, item.cantidad - 1)}><Minus size={16} /></button>
                      <span aria-live="polite">{item.cantidad}</span>
                      <button type="button" disabled={item.cantidad >= 99}
                        aria-label={`Añadir una unidad de ${item.nombre}`}
                        onClick={() => cambiarCantidad(item.idProducto, item.cantidad + 1)}><Plus size={16} /></button>
                    </div>
                    <button type="button" className="pedido-quitar"
                      aria-label={`Eliminar ${item.nombre} del carrito`}
                      onClick={() => eliminar(item.idProducto)}><Trash2 size={15} /> Eliminar</button>
                  </>
                )} />
              ))}
            </div>
            <aside className="pedido-resumen">
              <h2><ReceiptText size={22} /> Resumen del pedido</h2>
              <p className="pedido-fila"><span>Productos</span><strong>{items.length}</strong></p>
              <p className="pedido-fila"><span>Unidades</span><strong>{cantidadTotal}</strong></p>
              <p className="pedido-total"><span>Total</span><PrecioProducto precio={total} className="pedido-importe" /></p>
              <button type="button" className="pedido-boton" onClick={() => { setError(''); setSolicitud(claveSolicitud); }}>
                Hacer pedido <ArrowRight size={18} />
              </button>
              <p className="ec-ayuda"><ShieldCheck size={18} /> Paga con Yape. Tu boleta estará disponible cuando la tienda confirme el pago.</p>
              {error && <p className="ec-error" role="alert">{error}</p>}
            </aside>
          </div>
        )}
      </div>
      {solicitud && solicitud === claveSolicitud && items.length > 0 && (
        <Pago key={solicitud} items={items} total={total} clave={solicitud}
          datos={{ nombreContacto: nombreCuenta.slice(0, 80), ...borrador }} setDatos={setBorrador}
          cerrar={() => setSolicitud(null)} avisar={setError} />
      )}
    </main>
  );
}

export default Carrito;
