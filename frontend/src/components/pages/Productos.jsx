import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Search, SlidersHorizontal, X, RotateCcw, SearchX, ArrowRight, ChevronDown, Check,
} from 'lucide-react';
import TarjetaProducto from '../molecules/TarjetaProducto';
import ModalProductoDetalle from '../organisms/ModalProductoDetalle';
import Paginacion from '../molecules/Paginacion';
import { productosService } from '../../services/productos.service';
import { categoriasService } from '../../services/categorias.service';
import { getProductoImagen } from '../../services/api';
import logo from '../../assets/logo.png';
import './Productos.css';

function Productos() {
  const { search } = useLocation();
  const [categorias, setCategorias] = useState([]);
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState('');
  const [productoSeleccionado, setProductoSeleccionado] = useState(null);
  const [busqueda, setBusqueda] = useState(() => new URLSearchParams(search).get('q') || '');
  const [paginaActual, setPaginaActual] = useState(1);
  const [resultado, setResultado] = useState(null);
  const [mostrarSugerencias, setMostrarSugerencias] = useState(false);
  const buscadorRef = useRef(null);
  const inputRef = useRef(null);
  const contenidoRef = useRef(null);

  useEffect(() => {
    function cerrarFuera(evento) {
      if (!buscadorRef.current?.contains(evento.target)) setMostrarSugerencias(false);
    }
    document.addEventListener('pointerdown', cerrarFuera);
    return () => document.removeEventListener('pointerdown', cerrarFuera);
  }, []);

  useEffect(() => {
    let activo = true;
    categoriasService.getAll().then(datos => {
      if (!activo || !Array.isArray(datos)) return;
      const nombres = new Set();
      setCategorias(datos.filter(cat => {
        const nombre = cat.nombre?.trim().toLowerCase();
        if (!nombre || nombres.has(nombre)) return false;
        nombres.add(nombre);
        return true;
      }).map(cat => ({ id: cat._id || cat.idCategoria, nombre: cat.nombre })));
    }).catch(error => console.error('Error al consultar categorías', error));
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusqueda(new URLSearchParams(search).get('q') || '');
      setPaginaActual(1);
      setMostrarSugerencias(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [search]);

  // La lista y las sugerencias usan la misma consulta. No mostrar respuestas atrasadas.
  const texto = busqueda.trim();
  const clave = JSON.stringify([paginaActual, categoriaSeleccionada, texto]);
  useEffect(() => {
    let activo = true;
    const timer = setTimeout(async () => {
      try {
        const datos = await productosService.getPaginated({
          page: paginaActual, limit: 12, categoria: categoriaSeleccionada, q: texto,
        });
        if (activo) setResultado({
          clave, productos: datos?.data ?? datos ?? [], paginacion: datos?.pagination,
        });
      } catch {
        if (activo) setResultado({ clave, error: 'No se pudo cargar el catálogo. Inténtalo de nuevo en un momento.' });
      }
    }, texto ? 230 : 0);
    return () => { activo = false; clearTimeout(timer); };
  }, [clave, paginaActual, categoriaSeleccionada, texto]);

  const vigente = resultado?.clave === clave ? resultado : null;
  const productos = vigente?.productos || [];
  const total = vigente?.paginacion?.total ?? productos.length;
  const sugerencias = mostrarSugerencias && texto.length >= 2 ? productos.slice(0, 5) : [];
  const categoriaNombre = categorias.find(cat => cat.id === categoriaSeleccionada)?.nombre;
  const opciones = [{ id: '', nombre: 'Todas las categorías' }, ...categorias];

  function cambiarBusqueda(valor, sugerir = false) {
    setBusqueda(valor);
    setMostrarSugerencias(sugerir);
    setPaginaActual(1);
  }

  function buscar(evento) {
    evento?.preventDefault();
    cambiarBusqueda(texto);
    inputRef.current?.blur();
  }

  function filtrar(id) {
    setCategoriaSeleccionada(id);
    setMostrarSugerencias(false);
    setPaginaActual(1);
  }

  function cambiarPagina(pagina) {
    setPaginaActual(pagina);
    setMostrarSugerencias(false);
    contenidoRef.current?.scrollIntoView({ block: 'start' });
  }

  async function abrirDetalleProducto(prod) {
    setMostrarSugerencias(false);
    try {
      setProductoSeleccionado(await productosService.getById(prod._id || prod.idProducto));
    } catch {
      setProductoSeleccionado(prod);
    }
  }

  return (
    <main className="pagina-productos">
      <header className="productos-header">
        <h1>Catálogo de productos</h1>
        <p>Iluminación, conexiones y materiales eléctricos</p>
      </header>

      <div className="productos-layout">
        <aside className="filtros-sidebar" aria-label="Filtros">
          <h2><SlidersHorizontal size={17} aria-hidden="true" /> Categorías</h2>
          <ul className="lista-categorias">
            {opciones.map(cat => (
              <li key={cat.id}>
                <button type="button" aria-pressed={cat.id === categoriaSeleccionada}
                  onClick={() => filtrar(cat.id)}>
                  {cat.nombre}
                  {cat.id === categoriaSeleccionada && <Check size={16} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <div className="productos-contenido" ref={contenidoRef}>
          <div className="barra-productos">
            <div className="busqueda-contenedor" ref={buscadorRef}
              onBlur={evento => {
                if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) setMostrarSugerencias(false);
              }}
              onKeyDown={evento => {
                if (evento.key === 'Escape') setMostrarSugerencias(false);
              }}>
              <form onSubmit={buscar} className="busqueda-form" role="search">
                <Search size={19} className="icono-busqueda" aria-hidden="true" />
                <input
                  ref={inputRef} type="text" enterKeyHint="search"
                  aria-label="Buscar productos" placeholder="Buscar productos"
                  autoComplete="off" value={busqueda}
                  onChange={evento => cambiarBusqueda(evento.target.value, true)}
                  onFocus={() => setMostrarSugerencias(true)}
                />
                {busqueda && (
                  <button type="button" className="btn-limpiar" aria-label="Limpiar búsqueda"
                    onClick={() => { cambiarBusqueda(''); inputRef.current?.focus(); }}>
                    <X size={19} aria-hidden="true" />
                  </button>
                )}
                <button type="submit" className="btn-buscar" aria-label="Buscar">
                  <Search size={19} aria-hidden="true" /><span>Buscar</span>
                </button>
              </form>

              {sugerencias.length > 0 && (
                <div className="sugerencias-dropdown">
                  <div className="sugerencias-lista">
                    {sugerencias.map(item => (
                      <button type="button" key={item._id || item.idProducto}
                        className="sugerencia-item" onClick={() => abrirDetalleProducto(item)}>
                        <img src={getProductoImagen(item, logo)} alt="" className="sugerencia-img" />
                        <span className="sugerencia-nombre">{item.nombre}</span>
                        <span className="sugerencia-precio">S/ {Number(item.precio || 0).toFixed(2)}</span>
                      </button>
                    ))}
                  </div>
                  <button type="button" className="sugerencias-footer" onClick={buscar}>
                    Ver todos los resultados <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <label className="btn-filtro-mobile">
              <SlidersHorizontal size={17} aria-hidden="true" />
              <select aria-label="Filtrar por categoría" value={categoriaSeleccionada}
                onChange={evento => filtrar(evento.target.value)}>
                {opciones.map(cat => <option key={cat.id} value={cat.id}>{cat.nombre}</option>)}
              </select>
              <ChevronDown size={17} aria-hidden="true" />
            </label>
          </div>

          <div className="resumen-catalogo" role="status">
            <span>{!vigente ? 'Buscando productos…' : !vigente.error &&
              <><strong>{total}</strong> {total === 1 ? 'producto' : 'productos'}
                {texto && <> para «{texto}»</>}
                {categoriaNombre && <> en {categoriaNombre}</>}</>}</span>
            {(texto || categoriaSeleccionada) &&
              <button type="button" onClick={() => { cambiarBusqueda(''); filtrar(''); }}>
                <RotateCcw size={15} aria-hidden="true" /> Limpiar
              </button>}
          </div>

          {vigente?.error && <div className="mensaje-error" role="alert">{vigente.error}</div>}
          {!vigente && <div className="grid-productos" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="cargando-producto" />)}
          </div>}

          {productos.length > 0 && (
            <>
              <div className="grid-productos">
                {productos.map(prod => (
                  <TarjetaProducto key={prod._id || prod.idProducto} producto={prod}
                    onClick={() => abrirDetalleProducto(prod)} />
                ))}
              </div>
              <Paginacion pagination={vigente.paginacion} onCambiarPagina={cambiarPagina} />
            </>
          )}

          {vigente && !vigente.error && !productos.length && (
            <div className="sin-resultados-pro">
              <SearchX size={40} aria-hidden="true" />
              {texto || categoriaSeleccionada ? (
                <>
                  <h2>No encontramos productos con esos filtros</h2>
                  <button type="button" className="btn-buscar-todas-cats"
                    onClick={() => { cambiarBusqueda(''); filtrar(''); }}>
                    Ver todos los productos
                  </button>
                </>
              ) : (
                <h2>Aún no hay productos publicados</h2>
              )}
            </div>
          )}
        </div>
      </div>

      <ModalProductoDetalle producto={productoSeleccionado} onClose={() => setProductoSeleccionado(null)} />
    </main>
  );
}

export { Productos };
export default Productos;
