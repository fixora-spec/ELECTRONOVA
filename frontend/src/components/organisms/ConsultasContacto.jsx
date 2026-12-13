import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, Inbox, LockKeyhole, RefreshCw, Send, X } from "lucide-react";
import { AVISOS_MENSAJES, mensajesService, marcaConsulta } from "../../services/mensajes.service";
import FotoAdjunta from "../molecules/FotoAdjunta";
import VerFoto from "../molecules/VerFoto";

const formato = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short",
});
const fecha = valor => formato.format(new Date(valor));

// La lista escucha cambios locales. El hilo se refresca por separado para que
// marcar una respuesta como leída no vuelva a descargar su imagen.
function useRecarga(consultar, inicial, retirar) {
  const esLista = !inicial;
  const [datos, setDatos] = useState(inicial);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(esLista);
  const activo = useRef(null);
  const desde = useRef(marcaConsulta(inicial));

  const actualizar = useCallback(async () => {
    if (document.hidden) return;
    activo.current?.abort();
    const control = new AbortController();
    activo.current = control;
    setCargando(true);
    try {
      const nuevo = await consultar(control.signal, desde.current);
      if (control.signal.aborted) return;
      if (!nuevo.sinCambios) {
        desde.current = marcaConsulta(nuevo);
        setDatos(nuevo);
      }
      setError("");
    } catch (err) {
      if (!control.signal.aborted) {
        if (retirar && err.response?.status === 404) return retirar();
        setError(err.response?.data?.message || "No se pudo actualizar. Vuelve a intentarlo.");
      }
    } finally {
      if (!control.signal.aborted) setCargando(false);
    }
  }, [consultar, retirar]);

  useEffect(() => {
    const inicio = esLista && setTimeout(actualizar, 0);
    const intervalo = setInterval(actualizar, esLista ? 20000 : 15000);
    function cambio(evento) {
      const codigo = evento.detail?.retirada;
      if (codigo) setDatos(d => d && ({ ...d, mensajes: d.mensajes.filter(m => m.codigo !== codigo) }));
      actualizar();
    }
    window.addEventListener("focus", actualizar);
    document.addEventListener("visibilitychange", actualizar);
    if (esLista) window.addEventListener(AVISOS_MENSAJES, cambio);
    return () => {
      clearTimeout(inicio);
      clearInterval(intervalo);
      activo.current?.abort();
      document.removeEventListener("visibilitychange", actualizar);
      window.removeEventListener(AVISOS_MENSAJES, cambio);
      window.removeEventListener("focus", actualizar);
    };
  }, [actualizar, esLista]);

  function reemplazar(nuevo) {
    activo.current?.abort();
    setCargando(false);
    setError("");
    desde.current = marcaConsulta(nuevo);
    setDatos(nuevo);
  }

  return { datos, actualizar, reemplazar, error, cargando };
}

function Actualizar({ actualizar, cargando }) {
  return (
    <button type="button" className="co-icono" onClick={actualizar} disabled={cargando}
      title="Actualizar" aria-label="Actualizar">
      <RefreshCw size={17} aria-hidden="true" />
    </button>
  );
}

function MisConsultas({ abrir }) {
  const [page, setPage] = useState(1);
  const [abriendo, setAbriendo] = useState("");
  const [fallo, setFallo] = useState("");
  const consultar = useCallback(signal => mensajesService.mios({ page, signal }), [page]);
  const { datos, actualizar, error, cargando } = useRecarga(consultar, null);

  async function ver(codigo) {
    setAbriendo(codigo);
    setFallo("");
    try {
      abrir({ detalle: await mensajesService.detalle(codigo) });
    } catch (err) {
      if (err.response?.status === 404) actualizar();
      setFallo(err.response?.data?.message || "No se pudo abrir la consulta. Inténtalo de nuevo.");
    } finally {
      setAbriendo("");
    }
  }

  return (
    <>
      <div className="co-titulo">
        <Inbox aria-hidden="true" /><h2 id="co-titulo">Mis consultas</h2>
        <Actualizar actualizar={actualizar} cargando={cargando} />
      </div>
      {(fallo || error) && <p role="alert" className="co-error">{fallo || error}</p>}
      {!datos && cargando && <p role="status">Cargando consultas…</p>}
      {datos?.total === 0 && <p>Aquí podrás leer las respuestas del administrador y continuar la conversación.</p>}
      {datos && !datos.mensajes.length && page > 1 && (
        <button type="button" className="co-accion" onClick={() => setPage(1)}>Volver a la primera página</button>
      )}
      {datos?.mensajes.length > 0 && (
        <>
          <div className="co-lista" aria-live="polite">
            {datos.mensajes.map(item => (
              <button type="button" key={item.codigo} className={"co-fila" + (item.sinLeer ? " co-nueva" : "")}
                disabled={Boolean(abriendo)} onClick={() => ver(item.codigo)} aria-haspopup="dialog">
                <span>
                  <span className="co-fila-estado">
                    <span className={item.estado === "cerrado" ? "co-cerrada" : item.estado === "respondido" ? "co-atendida" : ""}>
                      {item.estado === "cerrado" ? (item.sinLeer ? "Cerrada · Sin leer" : "Cerrada")
                        : item.sinLeer ? "Nueva respuesta" : item.estado === "respondido" ? "Respondida" : "Pendiente"}
                    </span>
                    <time dateTime={item.actualizado}>{fecha(item.actualizado)}</time>
                  </span>
                  <strong>{item.motivo}</strong>
                  <span className="co-resumen">{abriendo === item.codigo ? "Abriendo…" : item.resumen}</span>
                </span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
          {datos.totalPages > 1 && (
            <div className="co-paginacion">
              <button type="button" className="co-icono" aria-label="Página anterior" disabled={cargando || datos.page === 1}
                onClick={() => setPage(datos.page - 1)}><ChevronLeft size={18} /></button>
              <span>Página {datos.page} de {datos.totalPages}</span>
              <button type="button" className="co-icono" aria-label="Página siguiente" disabled={cargando || datos.page >= datos.totalPages}
                onClick={() => setPage(datos.page + 1)}><ChevronRight size={18} /></button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function ConsultaAnterior({ abrir, cliente }) {
  const [codigo, setCodigo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  async function consultar(vincular) {
    if (cargando) return;
    const clave = codigo.trim().toLowerCase();
    if (!/^[a-f0-9]{48}$/.test(clave)) return setError("Copia los 48 caracteres del código privado.");
    setCargando(true);
    setError("");
    try {
      if (cliente && vincular) {
        abrir({ detalle: await mensajesService.vincular(clave) });
      } else {
        abrir({ detalle: await mensajesService.consultarInvitado(clave), clave });
      }
      setCodigo("");
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo abrir la consulta. Verifica el código e inténtalo de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <details>
      <summary>¿Tienes un código anterior?</summary>
      <form className="co-invitado" onSubmit={e => { e.preventDefault(); consultar(false); }}>
        <p>Usa el código privado de 48 caracteres para leer una consulta anterior de invitado.</p>
        <div className="contacto-campo">
          <label htmlFor="co-codigo">Código privado anterior</label>
          <input type="text" id="co-codigo" autoComplete="off" spellCheck="false" autoCapitalize="none"
            placeholder="Pega tu código" value={codigo} required maxLength={64} disabled={cargando}
            onChange={e => { setCodigo(e.target.value); setError(""); }} />
        </div>
        {error && <p className="co-error" role="alert">{error}</p>}
        <button type="submit" className="contacto-boton contacto-boton-azul" disabled={cargando} aria-haspopup="dialog">
          {cargando ? "Consultando…" : "Consultar"}
        </button>
        {cliente && <>
          <p>Si usaste el correo de esta cuenta, puedes incorporar la conversación a Mis consultas. Al vincularla, el código dejará de funcionar.</p>
          <button type="button" className="co-accion" disabled={cargando || !codigo.trim()} onClick={() => consultar(true)}>
            Vincular a mi cuenta
          </button>
        </>}
      </form>
    </details>
  );
}

export function BandejaConsultas({ cliente, abrir }) {
  return (
    <section id="consultas" className="co-bandeja" tabIndex={-1} aria-labelledby="co-titulo">
      <span className="contacto-subtitulo">SEGUIMIENTO</span>
      {cliente ? <MisConsultas abrir={abrir} /> : (
        <>
          <div className="co-titulo">
            <Inbox size={22} aria-hidden="true" /><h2 id="co-titulo">Mis consultas</h2>
          </div>
          <p>Inicia sesión con el correo que verificaste al enviar tu mensaje para ver la respuesta del administrador.</p>
          <Link className="contacto-boton contacto-boton-azul co-acceso" to="/login" state={{ volverA: "/contacto#consultas" }}>
            Iniciar sesión
          </Link>
        </>
      )}
      <ConsultaAnterior cliente={cliente} abrir={abrir} />
    </section>
  );
}

export function ConversacionContacto({ detalle, nueva, clave, cerrar, retirar }) {
  const dialogo = useRef(null);
  const historial = useRef(null);
  const [texto, setTexto] = useState("");
  const [imagen, setImagen] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [errorLectura, setErrorLectura] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState(nueva ? "Consulta enviada" : "");
  const consultar = useCallback((signal, desde) => clave
    ? mensajesService.consultarInvitado(clave, signal, desde)
    : mensajesService.detalle(detalle.codigo, signal, errorLectura ? undefined : desde), [clave, detalle.codigo, errorLectura]);
  const { datos, actualizar, reemplazar, error, cargando } = useRecarga(consultar, detalle, retirar);
  const cerrada = datos.estado === "cerrado";

  useEffect(() => {
    const ventana = dialogo.current;
    ventana.showModal();
    return () => ventana.close();
  }, []);

  useEffect(() => {
    const lista = historial.current;
    lista.scrollTop = lista.scrollHeight;
  }, [datos.version]);

  useEffect(() => {
    if (clave || !datos.sinLeer || document.hidden) return;
    let vigente = true;
    const inicio = setTimeout(async () => {
      try {
        await mensajesService.leer(datos.codigo, datos.version);
        if (vigente) setErrorLectura("");
      } catch (err) {
        if (vigente && err.response?.status === 404) return retirar();
        if (vigente) setErrorLectura("No se pudo marcar como leída. Actualiza la conversación para volver a intentarlo.");
      }
    }, 0);
    return () => { vigente = false; clearTimeout(inicio); };
  }, [clave, datos, retirar]);

  async function responder(e) {
    e.preventDefault();
    if (cerrada || clave || enviando || leyendo || !texto.trim()) return;
    setEnviando(true);
    setFallo("");
    setAviso("");
    try {
      const envio = { mensaje: texto.trim(), version: datos.version, ...(imagen && { imagen }) };
      const nuevo = await mensajesService.contestar(datos.codigo, envio);
      reemplazar(nuevo);
      setTexto("");
      setImagen("");
      setAviso("Mensaje enviado");
    } catch (err) {
      if (err.response?.status === 404) return retirar();
      if (err.response?.status === 409) actualizar();
      setFallo(err.response?.data?.message || "No se pudo enviar el mensaje. Actualiza la conversación e inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <dialog ref={dialogo} className="co-conversacion" aria-labelledby="co-asunto"
      onCancel={e => { e.preventDefault(); if (!enviando) cerrar(); }}>
      <div className="co-titulo">
        <h2 id="co-asunto">{datos.motivo}</h2>
        <Actualizar actualizar={actualizar} cargando={cargando || enviando} />
        <button type="button" className="co-icono" onClick={cerrar} disabled={enviando} aria-label="Cerrar conversación">
          <X size={20} />
        </button>
      </div>
      <div className="co-estado" role="status">
        {cerrada ? <><LockKeyhole size={16} />Conversación cerrada</>
          : datos.estado === "respondido" ? <><Check size={17} />El administrador respondió</>
          : <>{aviso && aviso + " · "}Esperando respuesta del administrador</>}
      </div>

      <div ref={historial} className="co-historial" role="log" aria-label="Mensajes">
        {datos.conversacion.map((item, i) => (
          <article className={item.autor === "admin" ? "co-admin" : "co-cliente"} key={i}>
            <div><strong>{item.autor === "admin" ? "Administrador" : "Tú"}</strong>
              <time dateTime={item.fecha}>{fecha(item.fecha)}</time></div>
            <p>{item.mensaje}</p>
            {item.imagen && <VerFoto imagen={item.imagen} titulo="Imagen adjunta" />}
          </article>
        ))}
      </div>
      {(error || (!cerrada && fallo) || (datos.sinLeer && errorLectura)) && <p role="alert" className="co-error">
        {error || errorLectura || fallo}
      </p>}
      {cerrada || clave ? (
        <p className="co-lectura">{cerrada ? "El administrador cerró la conversación. Si necesitas más ayuda, envía una nueva consulta."
          : "Consulta anterior de solo lectura. Para continuar, inicia sesión y vincula el código a tu cuenta."}</p>
      ) : <form className="co-replica" onSubmit={responder}>
        <div className="contacto-campo">
          <label htmlFor="co-responder">Tu respuesta</label>
          <textarea id="co-responder" placeholder="Escribe un mensaje…" rows={2} maxLength={1200}
            required value={texto} onChange={e => setTexto(e.target.value)} disabled={enviando} />
        </div>
        <details className="co-adjuntar">
          <summary>{imagen ? "Imagen adjunta · Revisar o quitar" : "Adjuntar una imagen"}</summary>
          <FotoAdjunta etiqueta="Imagen de la respuesta (opcional)" valor={imagen} onChange={setImagen}
            limite={5} disabled={enviando} onBusyChange={setLeyendo} />
        </details>
        <div className="co-pie">
          <span>{texto.length}/1200</span>
          <button className="contacto-boton contacto-boton-azul" type="submit" disabled={enviando || leyendo || !texto.trim()}>
            <Send size={16} />{enviando ? "Enviando…" : "Responder"}
          </button>
        </div>
      </form>}
    </dialog>
  );
}
