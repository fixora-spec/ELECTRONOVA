import { useEffect, useRef, useState } from 'react';
import { CarritoContext } from '../hooks/useCarrito';

const ALMACEN = 'electronova.carrito.v1';
const codigoProducto = /^[a-f\d]{24}$/i;
const claveValida = /^[a-f\d]{32}$/i;

function nuevaClave() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function carritoVacio() {
  return { items: [], claveSolicitud: nuevaClave() };
}

function leerCarrito(valor) {
  try {
    const datos = JSON.parse(valor);
    if (!claveValida.test(datos?.claveSolicitud) || !Array.isArray(datos.items)) return null;
    const ids = new Set();
    const validos = datos.items.length <= 50 && datos.items.every((item) => {
      if (!item || !codigoProducto.test(item.idProducto) || ids.has(item.idProducto)) return false;
      ids.add(item.idProducto);
      return typeof item.nombre === 'string' && Number.isFinite(item.precio) && item.precio >= 0 &&
        Number.isInteger(item.cantidad) && item.cantidad >= 1 && item.cantidad <= 99;
    });
    return validos ? datos : null;
  } catch {
    return null;
  }
}

function inicializar() {
  try {
    return leerCarrito(localStorage.getItem(ALMACEN)) || carritoVacio();
  } catch {
    return carritoVacio();
  }
}

function escribirCarrito(carrito) {
  // Las fotos subidas pueden pesar varios MB. Se recuperan del catálogo al volver.
  const items = carrito.items.map((item) => {
    if (/^(data:|blob:)/i.test(item.imagenPrincipal)) {
      return { ...item, imagenPrincipal: '', recuperarImagen: true };
    }
    return item;
  });
  try {
    localStorage.setItem(ALMACEN, JSON.stringify({ ...carrito, items }));
  } catch {
    // Con el almacenamiento del navegador desactivado, el carrito sigue disponible en memoria.
  }
}

export function CarritoProvider({ children }) {
  const [carrito, setCarrito] = useState(inicializar);
  const actual = useRef(carrito);

  useEffect(() => {
    const sincronizar = (evento) => {
      if (evento.key !== ALMACEN && evento.key !== null) return;
      const entrante = leerCarrito(evento.newValue) || carritoVacio();
      actual.current = entrante;
      setCarrito(entrante);
    };
    window.addEventListener('storage', sincronizar);
    return () => window.removeEventListener('storage', sincronizar);
  }, []);

  function guardar(items) {
    const siguiente = { items, claveSolicitud: nuevaClave() };
    actual.current = siguiente;
    escribirCarrito(siguiente);
    setCarrito(siguiente);
  }

  function agregar(producto) {
    const id = String(producto?._id || producto?.idProducto || '');
    if (!codigoProducto.test(id) || producto.estado === false) return false;
    const items = actual.current.items;
    const encontrado = items.find((item) => item.idProducto === id);
    if (encontrado?.cantidad >= 99 || (!encontrado && items.length >= 50)) return false;
    const precio = Number(producto.precio);
    if (!Number.isFinite(precio) || precio < 0) return false;
    const item = {
      idProducto: id,
      nombre: producto.nombre,
      categoria: producto.idCategoria?.nombre || '',
      precio,
      descripcionCorta: producto.descripcionCorta || '',
      descripcionCompleta: producto.descripcionCompleta || '',
      caracteristicas: producto.caracteristicas || '',
      especificacionesTec: producto.especificacionesTec || '',
      imagenPrincipal: producto.imagenes?.[0]?.ubicacion || producto.imagenPrincipal || '',
      cantidad: (encontrado?.cantidad || 0) + 1,
    };
    guardar(encontrado ? items.map((previo) => previo.idProducto === id ? item : previo) : [...items, item]);
    return true;
  }

  function cambiarCantidad(id, cantidad) {
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) return;
    const items = actual.current.items;
    if (!items.some((item) => item.idProducto === id && item.cantidad !== cantidad)) return;
    guardar(items.map((item) => item.idProducto === id ? { ...item, cantidad } : item));
  }

  function actualizarPrecios(precios) {
    const vigentes = new Map(precios.map(({ idProducto, precio }) => [idProducto, precio]));
    const cambios = [];
    const items = actual.current.items.map((item) => {
      const precio = vigentes.get(item.idProducto);
      if (!Number.isFinite(precio) || precio < 0 || precio === item.precio) return item;
      cambios.push(item.nombre);
      return { ...item, precio };
    });
    if (cambios.length) guardar(items);
    return cambios;
  }

  function eliminar(id) {
    guardar(actual.current.items.filter((item) => item.idProducto !== id));
  }

  function vincularBoleta(clave, codigo) {
    if (actual.current.claveSolicitud !== clave) return false;
    const siguiente = { ...actual.current, codigoBoleta: codigo };
    actual.current = siguiente;
    escribirCarrito(siguiente);
    setCarrito(siguiente);
    return true;
  }

  function completar(claveEnviada) {
    // Otra pestaña pudo añadir productos mientras se registraba el pedido.
    if (actual.current.claveSolicitud === claveEnviada) guardar([]);
  }

  return (
    <CarritoContext.Provider value={{
      ...carrito, cantidadTotal: carrito.items.reduce((total, item) => total + item.cantidad, 0),
      agregar, cambiarCantidad, actualizarPrecios, eliminar, vincularBoleta, completar,
    }}>
      {children}
    </CarritoContext.Provider>
  );
}
