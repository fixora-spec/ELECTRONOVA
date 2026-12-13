// Sección Hero de portada
import { useNavigate } from 'react-router-dom';
import { Truck, QrCode, Store } from 'lucide-react';
import Boton from '../atoms/Boton';
import imagenInicio from '../../assets/img-inicio.png';
import './SeccionHero.css';

const SeccionHero = () => {
  const navigate = useNavigate();

  return (
    <section className="hero">
      {/* Contenido principal */}
      <div className="hero-portada">
        <h1 className="hero-titulo">
          Todo en <br />
          <span className="hero-destacado">productos eléctricos</span><br />
          en un solo lugar
        </h1>
        <p className="hero-descripcion">
          Encuentra focos LED, interruptores, tomacorrientes, cables y soquetes para tu hogar o negocio.
        </p>
        <Boton variant="secundario" onClick={() => navigate('/productos')}>Ver catálogo</Boton>

        {/* Beneficios */}
        <div className="hero-beneficios">
          <div className="hero-beneficio">
            <Truck size={22} aria-hidden="true" />
            <div className="beneficio-texto">
              <strong>Envío</strong>
              <span>a domicilio</span>
            </div>
          </div>
          <div className="hero-beneficio">
            <Store size={22} aria-hidden="true" />
            <div className="beneficio-texto">
              <strong>Recojo</strong>
              <span>en tienda</span>
            </div>
          </div>
          <div className="hero-beneficio">
            <QrCode size={22} aria-hidden="true" />
            <div className="beneficio-texto">
              <strong>Pago</strong>
              <span>con Yape</span>
            </div>
          </div>
        </div>
      </div>

      {/* Imagen destacada */}
      <div className="hero-imagen-fondo">
        <img src={imagenInicio} alt="Productos eléctricos" width="1536" height="1024" className="hero-imagen-destacada" />
        <div className="hero-slogan">Iluminando tus ideas.</div>
      </div>
    </section>
  );
};

export default SeccionHero;
