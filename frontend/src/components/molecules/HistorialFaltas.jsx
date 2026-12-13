import { useEffect, useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import ClaveAdmin from './ClaveAdmin';
import './HistorialFaltas.css';

const horaLima = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
});
const fecha = falta => falta.fecha ? horaLima.format(new Date(falta.fecha)) : 'Fecha no disponible';
const pedido = falta => 'Pedido #' + falta.codigo.slice(-8).toUpperCase() + (falta.eliminado ? ' (eliminado)' : '');

function ConfirmarFalta({ falta, cuenta, correo, disabled, cancelar, onEliminar }) {
  const ventana = useRef(null);
  const enviando = useRef(false);
  const titulo = useId();
  const efecto = useId();
  const [confirmado, setConfirmado] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const disponibles = Math.min(3, cuenta.restantes + 1);
  const vigente = cuenta.historial?.some(f => f.codigo === falta.codigo);
  const permitido = vigente && !disabled && !procesando && confirmado;

  useEffect(() => {
    const nodo = ventana.current;
    nodo.showModal();
    nodo.querySelector('h3').focus({ preventScroll: true });
    return () => nodo.close();
  }, []);

  async function confirmar(evento) {
    evento.preventDefault();
    if (!permitido || enviando.current) return;
    enviando.current = true;
    setProcesando(true);
    const campo = evento.currentTarget.elements.password;
    const password = campo.value;
    campo.value = '';
    setConfirmado(false);
    setError('');
    try {
      await onEliminar({ codigoFalta: falta.codigo, password });
      cancelar();
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo confirmar la eliminación. Revisa el historial e inténtalo de nuevo.');
    } finally {
      enviando.current = false;
      setProcesando(false);
    }
  }

  return (
    <dialog ref={ventana} className="hf-modal" aria-labelledby={titulo} aria-describedby={efecto}
      onCancel={e => { e.stopPropagation(); e.preventDefault(); if (!enviando.current) cancelar(); }}>
      <form onSubmit={confirmar} autoComplete="off">
        <header>
          <h3 id={titulo} tabIndex={-1}>¿Eliminar esta falta?</h3>
          <strong>{correo}</strong>
        </header>
        <section className="hf-datos">
          <strong>{pedido(falta)}</strong>
          <time dateTime={falta.fecha}>{fecha(falta)}</time>
          <p>{falta.motivo}</p>
        </section>
        <div id={efecto}>
          {vigente ? <>
            <strong>La cuenta quedará con {disponibles} de 3 oportunidades ({Math.round(disponibles * 100 / 3)}%).</strong>
            {cuenta.manual ? ' El bloqueo manual seguirá vigente.' :
              cuenta.bloqueada ? ' El cliente podrá volver a iniciar sesión.' : ''}
            {!falta.eliminado && ' El pedido seguirá anulado.'}
          </> : 'Esta falta ya no figura en el historial.'}
        </div>
        {vigente && <>
          <ClaveAdmin disabled={disabled} />
          <label className="hf-aceptar">
            <input type="checkbox" name="confirmarFalta" required checked={confirmado} disabled={disabled}
              onChange={e => setConfirmado(e.target.checked)} />
            Entiendo que la eliminación de esta falta es irreversible.
          </label>
          {error && <p role="alert">{error}</p>}
        </>}
        <div className="hf-acciones">
          <button type="button" disabled={procesando} onClick={cancelar}>
            {vigente ? 'Cancelar' : 'Cerrar'}
          </button>
          {vigente && <button type="submit" className="hf-confirmar" disabled={!permitido}>
            {procesando ? 'Eliminando…' : 'Confirmar eliminación'}
          </button>}
        </div>
      </form>
    </dialog>
  );
}

export default function HistorialFaltas({ cuenta, correo, disabled, onEliminar }) {
  const [elegida, elegir] = useState(null);
  const { historial } = cuenta;
  return <>
    {historial?.length > 0 && <details className="hf-lista">
      <summary>Historial de faltas ({historial.length})</summary>
      {historial.map(falta => <div className="hf-fila" key={falta.codigo}>
        <div>
          <strong>{pedido(falta)}</strong>
          <time dateTime={falta.fecha}>{fecha(falta)}</time>
          <p>{falta.motivo}</p>
        </div>
        <button type="button" disabled={disabled} aria-haspopup="dialog"
          aria-label={'Eliminar falta del ' + pedido(falta)} onClick={() => elegir(falta)}>
          <Trash2 size={16} aria-hidden="true" /> Eliminar falta
        </button>
      </div>)}
    </details>}
    {elegida && <ConfirmarFalta
      falta={elegida} cuenta={cuenta} correo={correo}
      disabled={disabled} cancelar={() => elegir(null)} onEliminar={onEliminar} />}
  </>;
}
