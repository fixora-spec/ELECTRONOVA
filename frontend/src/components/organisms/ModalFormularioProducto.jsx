// Modal de formulario de producto
import { useEffect, useRef, useState } from 'react';
import { X, Image as ImageIcon } from 'lucide-react';
import { productosService } from '../../services/productos.service';
import { resolveImageUrl } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import BotonCerrarModal from '../atoms/BotonCerrarModal';

const MAX_IMAGENES = 3;

const ModalFormularioProducto = ({ modoEdicion, productoInicial, categorias, onClose, onSuccess }) => {
  const { admin } = useAuth();
  const [productoActual, setProductoActual] = useState(productoInicial);
  const [guardando, setGuardando] = useState(false);

  const urlsLocales = useRef(new Set());
  const cantidadImagenes = productoActual.previewImagenes.length;

  useEffect(() => {
    const urls = urlsLocales.current;
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, []);

  // Manejo de campos e imágenes
  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setProductoActual({
      ...productoActual,
      [name]: type === 'checkbox' ? checked : value
    });
  };

  const handleImagenChange = (e) => {
    const files = Array.from(e.target.files);
    if (files.length > 0) {
      const disponibles = MAX_IMAGENES - cantidadImagenes;

      if (disponibles <= 0) {
        alert(`Puedes guardar hasta ${MAX_IMAGENES} imágenes por producto.`);
        e.target.value = null;
        return;
      }

      const archivosPermitidos = files.slice(0, disponibles);
      const nuevosArchivos = [...productoActual.imagenes, ...archivosPermitidos];
      const nuevosPreviews = [...productoActual.previewImagenes, ...archivosPermitidos.map((f) => {
        const url = URL.createObjectURL(f);
        urlsLocales.current.add(url);
        return url;
      })];

      setProductoActual({
        ...productoActual,
        imagenes: nuevosArchivos,
        previewImagenes: nuevosPreviews
      });

      if (files.length > disponibles) {
        alert(`Se agregaron ${disponibles} de ${files.length} fotos. El límite es de ${MAX_IMAGENES} por producto.`);
      }

      e.target.value = null;
    }
  };

  const handleEliminarImagen = (index) => {
    const nuevasPreviews = [...productoActual.previewImagenes];
    const [eliminada] = nuevasPreviews.splice(index, 1);
    if (urlsLocales.current.delete(eliminada)) URL.revokeObjectURL(eliminada);

    const nuevasImagenes = [...productoActual.imagenes];

    if (nuevasImagenes.length === productoActual.previewImagenes.length) {
      nuevasImagenes.splice(index, 1);
    } else {
      const numExistentes = productoActual.previewImagenes.length - productoActual.imagenes.length;
      if (index >= numExistentes) {
        nuevasImagenes.splice(index - numExistentes, 1);
      }
    }

    setProductoActual({
      ...productoActual,
      imagenes: nuevasImagenes,
      previewImagenes: nuevasPreviews
    });
  };

  // Envío de formulario
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cantidadImagenes > MAX_IMAGENES) {
      alert(`Elige hasta ${MAX_IMAGENES} imágenes antes de guardar el producto.`);
      return;
    }
    setGuardando(true);

    try {
      const formData = new FormData();
      formData.append('nombre', productoActual.nombre);
      formData.append('precio', productoActual.precio);
      formData.append('idCategoria', productoActual.idCategoria);
      formData.append('descripcionCorta', productoActual.descripcionCorta);
      formData.append('descripcionCompleta', productoActual.descripcionCompleta);
      formData.append('especificacionesTec', productoActual.especificacionesTec);
      formData.append('caracteristicas', productoActual.caracteristicas);
      formData.append('productoDestacado', Boolean(productoActual.productoDestacado));
      formData.append('estado', productoActual.estado !== false);
      const adminId = admin?.id || admin?._id;
      if (adminId) {
        formData.append('idAdministrador', adminId);
      }

      if (productoActual.imagenes && productoActual.imagenes.length > 0) {
        productoActual.imagenes.forEach((img) => {
          formData.append('imagenes', img);
        });
      }

      const imagenesExistentesUrls = productoActual.previewImagenes.filter(
        (p) =>
          typeof p === 'string' &&
          (p.startsWith('/') || p.startsWith('http') || p.startsWith('data:image')) &&
          !p.startsWith('blob:')
      );
      formData.append('imagenesExistentes', JSON.stringify(imagenesExistentesUrls));

      if (modoEdicion) {
        await productosService.update(productoActual._id, formData);
      } else {
        await productosService.create(formData);
      }

      onSuccess();
    } catch (err) {
      alert(err.response?.data?.message || 'Error al guardar el producto');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-contenido modal-contenido-producto" role="dialog" aria-modal="true" aria-labelledby="titulo-admin-producto">
        {/* Cabecera */}
        <div className="modal-cabecera">
          <h3 id="titulo-admin-producto">{modoEdicion ? 'Editar Producto' : 'Nuevo Producto'}</h3>
          <BotonCerrarModal onClick={onClose} className="btn-cerrar-modal" />
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="modal-formulario formulario-admin-producto">
          <div className="admin-productos-grid">
            <div>
              <div className="form-grupo">
                <label htmlFor="admin-nombre">Nombre del producto *</label>
                <input type="text" id="admin-nombre" name="nombre" value={productoActual.nombre} onChange={handleInputChange} required />
              </div>

              <div className="form-grupo admin-precio-categoria">
                <div>
                  <label htmlFor="admin-precio">Precio (S/) *</label>
                  <input type="number" step="0.01" id="admin-precio" name="precio" value={productoActual.precio} onChange={handleInputChange} required />
                </div>
                <div>
                  <label htmlFor="admin-idCategoria">Categoría *</label>
                  <select id="admin-idCategoria" name="idCategoria" value={productoActual.idCategoria} onChange={handleInputChange} required>
                    <option value="">Seleccione una categoría</option>
                    {categorias.map((cat) => (
                      <option key={cat._id} value={cat._id}>{cat.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grupo">
                <label htmlFor="admin-descripcionCorta">Descripción corta *</label>
                <textarea id="admin-descripcionCorta" name="descripcionCorta" value={productoActual.descripcionCorta} onChange={handleInputChange} rows="2" required></textarea>
              </div>

              <div className="form-grupo">
                <label htmlFor="admin-descripcionCompleta">Descripción completa</label>
                <textarea id="admin-descripcionCompleta" name="descripcionCompleta" value={productoActual.descripcionCompleta} onChange={handleInputChange} rows="4"></textarea>
              </div>
            </div>

            <div>
              <div className="form-grupo">
                <label htmlFor="admin-especificacionesTec">Especificaciones técnicas</label>
                <textarea id="admin-especificacionesTec" name="especificacionesTec" value={productoActual.especificacionesTec} onChange={handleInputChange} rows="3"></textarea>
              </div>

              <div className="form-grupo">
                <label htmlFor="admin-caracteristicas">Características</label>
                <textarea id="admin-caracteristicas" name="caracteristicas" value={productoActual.caracteristicas} onChange={handleInputChange} rows="3"></textarea>
              </div>

              <div className="form-grupo admin-opciones-producto">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', backgroundColor: '#f8f9fa', padding: '0.8rem', borderRadius: '6px', fontSize: '0.9rem' }}>
                  <input type="checkbox" name="productoDestacado" checked={productoActual.productoDestacado} onChange={handleInputChange} style={{ width: 'auto' }} />
                  Destacado (Inicio)
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', backgroundColor: productoActual.estado !== false ? '#e6f4ea' : '#fce8e6', padding: '0.8rem', borderRadius: '6px', fontSize: '0.9rem', color: productoActual.estado !== false ? '#137333' : '#c5221f', fontWeight: 'bold' }}>
                  <input type="checkbox" name="estado" checked={productoActual.estado !== false} onChange={handleInputChange} style={{ width: 'auto' }} />
                  {productoActual.estado !== false ? 'Producto Activo' : 'Producto Inactivo'}
                </label>
              </div>

              <div className="form-grupo">
                <label htmlFor="file-upload">Fotos del producto (máximo {MAX_IMAGENES})</label>
                <div className="custom-file-upload">
                  <input
                    type="file"
                    id="file-upload"
                    accept="image/*"
                    multiple
                    onChange={handleImagenChange}
                    className="file-input-hidden"
                  />
                  {cantidadImagenes < MAX_IMAGENES && (
                    <label htmlFor="file-upload" className="btn-file-upload">
                      <ImageIcon size={18} /> Seleccionar fotos
                    </label>
                  )}
                  <span className="file-name-display" role="status">
                    {cantidadImagenes} de {MAX_IMAGENES} fotos
                  </span>
                </div>

                {productoActual.previewImagenes && productoActual.previewImagenes.length > 0 && (
                  <div style={{ marginTop: '0.8rem', border: '1px dashed var(--primary-blue)', padding: '0.5rem', borderRadius: '6px', backgroundColor: '#fafafa', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {productoActual.previewImagenes.map((prev, index) => (
                      <div key={index} style={{ position: 'relative', width: 'calc(33.33% - 0.4rem)', aspectRatio: '1/1' }}>
                        <img
                          src={resolveImageUrl(prev)}
                          alt={`Foto ${index + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '4px' }}
                        />
                        <button
                          type="button"
                          onClick={() => handleEliminarImagen(index)}
                          style={{
                            position: 'absolute',
                            top: '-5px',
                            right: '-5px',
                            backgroundColor: '#d93025',
                            color: 'white',
                            border: 'none',
                            borderRadius: '50%',
                            width: '30px',
                            height: '30px',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            cursor: 'pointer',
                            padding: 0,
                            boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                          }}
                          title="Eliminar imagen"
                          aria-label={`Eliminar imagen ${index + 1}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="modal-acciones">
            <button type="button" className="btn-secundario" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn-primario" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar Producto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ModalFormularioProducto;
