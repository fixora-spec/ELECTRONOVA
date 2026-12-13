import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, Clock, Inbox, Mail, MailCheck, MapPin, PencilLine, Phone, Send, X } from "lucide-react";
import { telefonoVisible, useWhatsApp } from "../../context/WhatsAppContext";
import { useAuth } from "../../hooks/useAuth";
import { AVISOS_MENSAJES, mensajesService } from "../../services/mensajes.service";
import { correoTienda, ubicacionTienda } from "../../config/contacto";
import { crearReto } from "../../services/codigoCorreo";
import CodigoCorreo from "../organisms/CodigoCorreo";
import FotoAdjunta from "../molecules/FotoAdjunta";
import { BandejaConsultas, ConversacionContacto } from "../organisms/ConsultasContacto";
import "./Contacto.css";

const DATOS_CONTACTO = {
  correo: correoTienda,
  horario: { dias: "Lunes a sábado", horas: "8:00 a. m. a 6:00 p. m." },
};

function Formulario({ cliente, abrir }) {
  const [mensaje, setMensaje] = useState("");
  const [imagen, setImagen] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [reto, setReto] = useState(null);
  const [pendiente, setPendiente] = useState(null);
  const formularioRef = useRef(null);

  function restablecer() {
    formularioRef.current?.reset();
    setMensaje("");
    setImagen("");
  }

  function cerrar(corregir = false) {
    setPendiente(null);
    if (!formularioRef.current.elements.correo.value) setReto(null);
    if (corregir) {
      const correo = formularioRef.current.elements.correo;
      requestAnimationFrame(() => { correo.focus(); correo.select(); });
    }
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (enviando || leyendo || pendiente) return;
    const formulario = evento.currentTarget;
    const campos = formulario.elements;
    const nombre = campos.nombre.value.trim();
    const correo = campos.correo.value.trim().toLowerCase();
    const telefono = campos.telefono.value.trim().replace(/[\s()-]/g, "").replace(/^\+?51(?=9\d{8}$)/, "");
    if (nombre.length < 2) campos.nombre.setCustomValidity("Escribe tu nombre completo.");
    if (telefono && !/^9\d{8}$/.test(telefono)) {
      campos.telefono.setCustomValidity("Usa un celular de 9 dígitos que empiece con 9.");
    }
    if (mensaje.trim().length < 10) campos.mensaje.setCustomValidity("Escribe al menos 10 caracteres.");
    if (!formulario.reportValidity()) return;
    const datos = { nombre, telefono, correo, motivo: campos.motivo.value, mensaje: mensaje.trim(), imagen };
    setEnviando(true);
    setError("");
    try {
      if (!cliente) {
        if (reto?.correo !== correo || reto.vence <= Date.now()) {
          setReto(crearReto(correo, await mensajesService.solicitarCodigo(correo)));
        }
        setPendiente(datos);
        return;
      }
      const detalle = await mensajesService.crear(datos, true);
      restablecer();
      abrir({ detalle, nueva: true });
    } catch (err) {
      setError(err.response?.data?.message || (cliente ? "No se pudo enviar la consulta. Inténtalo de nuevo."
        : "No se pudo solicitar el código. Inténtalo de nuevo o inicia sesión."));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section id="consulta-nueva" className="contacto-formulario-panel" aria-labelledby="contacto-form-titulo" tabIndex={-1}>
      <span className="contacto-subtitulo">NUEVA CONSULTA</span>
      <h2 id="contacto-form-titulo">¿En qué podemos ayudarte?</h2>
      <p className="contacto-descripcion">{cliente
        ? "El administrador te responderá aquí. Revisa el estado en Mis consultas."
        : <>Para enviar sin iniciar sesión, verifica el correo de tu cuenta con un código de un solo uso. ¿Aún no tienes cuenta? <Link className="co-enlace" to="/registro">Regístrate</Link>.</>}</p>
      <form id="contacto-formulario" ref={formularioRef} onSubmit={enviar} onInput={e => e.target.setCustomValidity?.("")}>
        <fieldset disabled={enviando} className="contacto-formulario">
          <p className="contacto-campos-nota">Los campos con <span aria-hidden="true">*</span> son obligatorios.</p>
          <div className="contacto-fila">
            <div className="contacto-campo">
              <label htmlFor="contacto-nombre">Nombre completo <span aria-hidden="true">*</span></label>
              <input id="contacto-nombre" name="nombre" type="text" placeholder="Tu nombre completo" required
                autoComplete="name" minLength={2} maxLength={90}
                defaultValue={[cliente?.nombres, cliente?.apellidos].filter(Boolean).join(" ").slice(0, 90)} />
            </div>
            <div className="contacto-campo">
              <label htmlFor="contacto-telefono">Teléfono <span className="contacto-opcional">(opcional)</span></label>
              <input id="contacto-telefono" name="telefono" type="tel" placeholder="Ej. 9XX XXX XXX" autoComplete="tel" maxLength={18} />
            </div>
          </div>
          <div className="contacto-fila">
            <div className="contacto-campo">
              <label htmlFor="contacto-correo">Correo <span aria-hidden="true">*</span></label>
              <input id="contacto-correo" name="correo" type="email" placeholder="tu@correo.com" autoComplete="email"
                required maxLength={150} defaultValue={cliente?.correo || ""} readOnly={Boolean(cliente?.correo)} />
            </div>
            <div className="contacto-campo">
              <label htmlFor="contacto-motivo">Motivo de consulta <span aria-hidden="true">*</span></label>
              <select id="contacto-motivo" name="motivo" required defaultValue="">
                <option value="" disabled>Selecciona una opción</option>
                <option>Consulta de productos</option>
                <option>Solicitar una cotización</option>
                <option>Disponibilidad y pedidos</option>
                <option>Consulta sobre mi compra</option>
                <option>Otro motivo</option>
              </select>
            </div>
          </div>
          <div className="contacto-campo">
            <label htmlFor="contacto-mensaje">Tu mensaje <span aria-hidden="true">*</span></label>
            <textarea id="contacto-mensaje" name="mensaje" rows={4} required minLength={10} maxLength={1200}
              placeholder="Indica el producto, la cantidad o los detalles de tu consulta…"
              value={mensaje} onChange={e => setMensaje(e.target.value)} aria-describedby="contacto-mensaje-ayuda" />
            <div id="contacto-mensaje-ayuda" className="contacto-mensaje-ayuda">
              <span>Mínimo 10 caracteres.</span><span>{mensaje.length}/1200</span>
            </div>
          </div>
          <FotoAdjunta etiqueta="Imagen (opcional)" valor={imagen} onChange={setImagen}
            limite={5} disabled={enviando} onBusyChange={setLeyendo} />
          <p className="contacto-descripcion">
            Usamos tus datos para atender tu consulta.{' '}
            <a className="co-enlace" href="/privacidad.html" target="_blank" rel="noopener noreferrer">Política de privacidad</a>
          </p>
          {error && <p className="co-error" role="alert">{error}</p>}
          <button className="contacto-boton contacto-boton-azul" type="submit" disabled={leyendo || enviando}>
            {cliente ? <Send /> : <MailCheck />}
            {cliente ? (enviando ? "Enviando…" : "Enviar") : (enviando ? "Solicitando código…" : "Verificar mi correo")}
          </button>
        </fieldset>
      </form>
      {pendiente && (
        <CodigoCorreo tipo="contacto" reto={reto} actualizarReto={setReto} cerrar={cerrar}
          solicitar={() => mensajesService.solicitarCodigo(reto.correo)}
          confirmar={async datosCodigo => {
            await mensajesService.crear({ ...pendiente, ...datosCodigo }, false);
            restablecer();
          }}
        />
      )}
    </section>
  );
}

function MediosContacto() {
  const { consultas } = useWhatsApp();
  return (
    <section className="contacto-datos" aria-label="Datos de la tienda">
      {consultas && (
        <div className="contacto-dato">
          <span className="contacto-dato-icono"><Phone /></span>
          <span>
            <a href={'tel:+' + consultas}>
              <span className="contacto-dato-titulo">Llámanos</span>
              <strong>{telefonoVisible(consultas)}</strong>
            </a>
            <a className="contacto-whatsapp" href={'https://wa.me/' + consultas} target="_blank"
              rel="noopener noreferrer">Escribir por WhatsApp <ArrowUpRight size={15} /></a>
          </span>
        </div>
      )}
      <a className="contacto-dato" href={'mailto:' + DATOS_CONTACTO.correo}>
        <span className="contacto-dato-icono"><Mail /></span>
        <span><span className="contacto-dato-titulo">Correo de ventas</span><strong>{DATOS_CONTACTO.correo}</strong></span>
      </a>
      <div className="contacto-dato">
        <span className="contacto-dato-icono"><Clock /></span>
        <span><span className="contacto-dato-titulo">Horario de atención</span>
          <strong>{DATOS_CONTACTO.horario.dias}</strong><span className="contacto-dato-detalle">{DATOS_CONTACTO.horario.horas}</span></span>
      </div>
    </section>
  );
}

function Mapa() {
  return (
    <section className="contacto-ubicacion" aria-labelledby="contacto-ubicacion-titulo">
      <div className="contacto-ubicacion-cabecera">
        <span className="contacto-subtitulo">VEN A VISITARNOS</span>
        <h2 id="contacto-ubicacion-titulo">Tienda ELECTRONOVA</h2>
        <p><MapPin />{ubicacionTienda.direccion}</p>
      </div>
      <iframe className="contacto-mapa" title="Ubicación de ELECTRONOVA en Google Maps"
        src={ubicacionTienda.mapa} loading="lazy" referrerPolicy="no-referrer" allowFullScreen />
      <div className="contacto-mapa-pie">
        <a href={ubicacionTienda.enlace} target="_blank" rel="noopener noreferrer">Ver en Google Maps <ArrowUpRight /></a>
        <a href={ubicacionTienda.ruta} target="_blank" rel="noopener noreferrer">Cómo llegar <ArrowUpRight /></a>
      </div>
    </section>
  );
}

function PanelContacto({ cliente, admin }) {
  const [abierta, setAbierta] = useState(null);
  const [aviso, setAviso] = useState(false);
  const codigo = abierta?.detalle.codigo;
  const retirar = useCallback(() => {
    setAbierta(null);
    setAviso(true);
    window.dispatchEvent(new CustomEvent(AVISOS_MENSAJES, { detail: { retirada: codigo } }));
  }, [codigo]);

  function abrir(consulta) {
    setAviso(false);
    setAbierta(consulta);
  }

  return (
    <div className="contacto-principal">
      {admin ? (
        <section className="contacto-formulario-panel" id="consultas" tabIndex={-1}>
          <span className="contacto-subtitulo">ADMINISTRACIÓN</span>
          <h2>Mensajes de clientes</h2>
          <p className="contacto-descripcion">Consulta y responde los mensajes desde el panel de administración.</p>
          <Link to="/admin/mensajes" className="contacto-boton contacto-boton-azul co-acceso"><Inbox />Ir a Mensajes</Link>
        </section>
      ) : <Formulario cliente={cliente} abrir={abrir} />}
      <aside className="contacto-lateral" aria-label="Consultas y ubicación">
        {!admin && <BandejaConsultas cliente={cliente} abrir={abrir} />}
        <Mapa />
      </aside>
      {aviso && <div className="co-retirada" role="status">
        Esta conversación ya no está disponible.
        <button type="button" className="co-icono" onClick={() => setAviso(false)} aria-label="Cerrar aviso"><X size={17} /></button>
      </div>}
      {abierta && <ConversacionContacto {...abierta} retirar={retirar} cerrar={() => setAbierta(null)} />}
    </div>
  );
}

export function Contacto() {
  const { isCliente, isAdmin, user, verificandoSesion } = useAuth();
  const { hash, key } = useLocation();
  useEffect(() => {
    if (verificandoSesion || !["#consultas", "#consulta-nueva", "#contacto-formulario"].includes(hash)) return;
    const cuadro = requestAnimationFrame(() => {
      const destino = document.getElementById(hash === "#contacto-formulario" ? "consulta-nueva" : hash.slice(1));
      destino?.focus({ preventScroll: true });
      destino?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(cuadro);
  }, [hash, key, verificandoSesion]);

  return (
    <main className="contacto-page">
      <section className="contacto-hero" aria-labelledby="contacto-titulo">
        <div className="contacto-contenedor contacto-hero-grid">
          <div className="contacto-presentacion">
            <span className="contacto-etiqueta"><span /> CONTACTO ELECTRONOVA</span>
            <h1 id="contacto-titulo">Hablemos de <span>tu proyecto.</span></h1>
            <p>Consulta precios, disponibilidad o el estado de tu pedido.</p>
          </div>
          {!isAdmin && <div className="contacto-acciones">
            <Link className="contacto-boton contacto-boton-amarillo" to="#consulta-nueva">
              <PencilLine aria-hidden="true" /> Escribir una consulta
            </Link>
            <Link className="contacto-enlace-hero" to="#consultas">
              <Inbox size={19} aria-hidden="true" /> Mis consultas
            </Link>
          </div>}
        </div>
      </section>
      <div className="contacto-contenedor contacto-cuerpo">
        {verificandoSesion ? <p role="status">Cargando consultas…</p> :
          <PanelContacto key={user?._id || user?.id || "invitado"} cliente={isCliente ? user : null} admin={isAdmin} />}
        <MediosContacto />
      </div>
    </main>
  );
}
