// Pie de página
import { MapPin, Phone, Mail, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { telefonoVisible, useWhatsApp } from '../../context/WhatsAppContext';
import { correoTienda, ubicacionTienda } from '../../config/contacto';
import logoImg from '../../assets/logo.png';
import './PieDePagina.css';

const PieDePagina = () => {
  const { consultas } = useWhatsApp();
  const handleScrollTop = () => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'smooth',
    });
  };

  return (
    <footer className="pie-pagina">
      <div className="pie-pagina-contenedor">
        {/* Marca y redes */}
        <div className="pie-columna">
          <Link to="/" onClick={handleScrollTop} className="pie-logo-link" title="Ir al inicio">
            <div className="pie-logo">
              <img src={logoImg} alt="" width="45" height="45" />
              <div className="logo-texto">
                <span className="logo-electronova-blanco">ELECTRONOVA</span>
                <span className="logo-slogan-blanco">Soluciones eléctricas para un mejor futuro</span>
              </div>
            </div>
          </Link>
          <p className="pie-descripcion">
            Focos, interruptores, tomacorrientes y materiales eléctricos para tu hogar o negocio.
          </p>
          <div className="pie-redes">
            <span className="red-icono">f</span>
            <span className="red-icono">ig</span>
            {consultas && (
              <a className="red-icono" href={`https://wa.me/${consultas}`} target="_blank"
                rel="noopener noreferrer" aria-label={'WhatsApp de ELECTRONOVA ' + telefonoVisible(consultas)}
                title={'WhatsApp ' + telefonoVisible(consultas)}>wa</a>
            )}
            <span className="red-icono">yt</span>
          </div>
        </div>

        {/* Enlaces rápidos */}
        <div className="pie-columna">
          <h4 className="pie-titulo">Enlaces rápidos</h4>
          <ul className="pie-enlaces">
            <li><Link to="/" onClick={handleScrollTop}> Inicio</Link></li>
            <li><Link to="/productos" onClick={handleScrollTop}> Productos</Link></li>
            <li><Link to="/nosotros" onClick={handleScrollTop}> Empresa</Link></li>
            <li><Link to="/contacto" onClick={handleScrollTop}> Contacto</Link></li>
            <li><a href="/privacidad.html">Política de privacidad</a></li>
            <li><a href="/condiciones.html">Condiciones de uso</a></li>
          </ul>
        </div>

        {/* Contacto */}
        <div className="pie-columna">
          <h4 className="pie-titulo">Información de contacto</h4>
          <ul className="pie-contacto">
            <li>
              <MapPin size={18} />
              <a href={ubicacionTienda.enlace} target="_blank" rel="noopener noreferrer">{ubicacionTienda.direccion}</a>
            </li>
            {consultas && (
              <li>
                <Phone size={18} />
                <div>
                  <a href={`tel:+${consultas}`} aria-label={'Llamar al ' + telefonoVisible(consultas)}>{telefonoVisible(consultas)}</a>
                  <a className="pie-whatsapp" href={`https://wa.me/${consultas}`} target="_blank"
                    rel="noopener noreferrer">Escribir por WhatsApp</a>
                </div>
              </li>
            )}
            <li>
              <Mail size={18} />
              <a href={'mailto:' + correoTienda}>{correoTienda}</a>
            </li>
            <li>
              <Clock size={18} />
              <span>Lun - Sáb: 8:00 a.m. - 6:00 p.m.</span>
            </li>
          </ul>
        </div>

        {/* Ubicación */}
        <div className="pie-columna pie-columna-mapa">
          <div className="pie-mapa-placeholder">
            <MapPin size={32} className="pie-mapa-icono" />
            <p>Visítanos en nuestra tienda</p>
            <a href={ubicacionTienda.ruta} target="_blank" rel="noopener noreferrer" className="pie-mapa-enlace">Cómo llegar →</a>
          </div>
        </div>
      </div>

      {/* Derechos de autor */}
      <div className="pie-pagina-inferior">
        <p>© 2026 ELECTRONOVA. Todos los derechos reservados.</p>
        <p>Desarrollado con tecnología para un mejor futuro.</p>
      </div>
    </footer>
  );
};

export default PieDePagina;
