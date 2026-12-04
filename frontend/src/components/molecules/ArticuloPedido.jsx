import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { productosService } from '../../services/productos.service';
import { getProductoImagen, resolveImageUrl } from '../../services/api';
import { centimosDelPrecio } from '../../services/pedidos.service';
import PrecioProducto from '../atoms/PrecioProducto';

function FotoArticulo({ item }) {
  const [recuperada, setRecuperada] = useState('');
  const [imagenFallida, setImagenFallida] = useState('');
  useEffect(() => {
    if (item.imagenPrincipal || !item.recuperarImagen) return;
    let vigente = true;
    productosService.getById(item.idProducto).then((producto) => {
      if (vigente) setRecuperada(getProductoImagen(producto, ''));
    }).catch(() => {});
    return () => { vigente = false; };
  }, [item.idProducto, item.imagenPrincipal, item.recuperarImagen]);

  const imagen = resolveImageUrl(item.imagenPrincipal || recuperada, '');
  return (
    <div className="pedido-foto">
      {imagen && imagen !== imagenFallida
        ? <img src={imagen} alt="" loading="lazy" onError={() => setImagenFallida(imagen)} />
        : <Package aria-hidden="true" size={28} />}
    </div>
  );
}

export default function ArticuloPedido({ item, acciones }) {
  const campos = [
    ['Descripción completa', item.descripcionCompleta],
    ['Características', item.caracteristicas],
    ['Especificaciones técnicas', item.especificacionesTec],
  ];
  const precioCentimos = centimosDelPrecio(item.precio);
  const subtotal = item.subtotal ?? precioCentimos * item.cantidad / 100;

  return (
    <article className="pedido-articulo">
      <FotoArticulo item={item} />
      <div className="pedido-articulo-info">
        {item.categoria && <p className="pedido-categoria">{item.categoria}</p>}
        <h2>{item.nombre}</h2>
        {item.descripcionCorta && <p className="pedido-descripcion">{item.descripcionCorta}</p>}
        <p className="pedido-unitario">Precio unitario <PrecioProducto precio={precioCentimos / 100} className="pedido-importe" /></p>
        <details className="pedido-ficha">
          <summary>Ficha del producto</summary>
          <dl>
            <dt>Código del producto</dt><dd>{item.idProducto}</dd>
            {campos.filter(([, texto]) => texto).map(([titulo, texto]) => (
              <div key={titulo}><dt>{titulo}</dt><dd>{texto}</dd></div>
            ))}
          </dl>
        </details>
      </div>
      <div className="pedido-articulo-acciones">
        {acciones || <span className="pedido-cantidad-fija">Cantidad <strong>{item.cantidad}</strong></span>}
        <span className="pedido-parcial">Subtotal <strong><PrecioProducto precio={subtotal} className="pedido-importe" /></strong></span>
      </div>
    </article>
  );
}
