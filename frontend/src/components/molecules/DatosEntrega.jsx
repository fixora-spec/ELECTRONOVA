import { useRef } from 'react';
import { MapPin, Phone, UserPlus, X } from 'lucide-react';
import FotoAdjunta from './FotoAdjunta';
import './DatosEntrega.css';

function Celular({ valor, cambiar, numero = 1, obligatorio = true, repetido = false }) {
  const principal = numero === 1;
  return (
    <label className="ec-control">
      {principal ? 'Celular de contacto' : 'Celular'}
      <input name={principal ? 'telefono' : 'telefono' + numero} type="tel" inputMode="numeric"
        value={valor} onChange={e => cambiar(e.target.value)} autoComplete={principal ? 'tel-national' : 'off'}
        placeholder="9 dígitos" maxLength={9} pattern="9[0-9]{8}" title="Ingresa 9 dígitos, empezando por 9"
        required={obligatorio} aria-invalid={repetido || undefined}
        aria-describedby={repetido ? 'ec-duplicado-' + numero : undefined} />
      {repetido && <small id={'ec-duplicado-' + numero} role="alert">Este celular ya figura en el pedido.</small>}
    </label>
  );
}

export default function DatosEntrega({ datos, cambiar, ocupado, alLeerFoto }) {
  const { tipo, telefono, contactos } = datos;
  const lista = useRef(null);
  const agregar = useRef(null);
  const envio = tipo === 'envio';

  function agregarContacto() {
    if (contactos.length >= 2) return;
    cambiar({ contactos: [...contactos, { nombre: '', telefono: '' }] });
    requestAnimationFrame(() => lista.current?.querySelector('[name="nombreContacto' + (contactos.length + 2) + '"]')?.focus());
  }

  function quitarContacto(indice) {
    cambiar({ contactos: contactos.filter((_, i) => i !== indice) });
    requestAnimationFrame(() => agregar.current?.focus());
  }

  function actualizarContacto(indice, campo) {
    cambiar({ contactos: contactos.map((c, i) => i === indice ? { ...c, ...campo } : c) });
  }

  const movil = <Celular valor={telefono} cambiar={valor => cambiar({ telefono: valor })} />;
  if (!envio) return <fieldset disabled={ocupado}>{movil}</fieldset>;

  return (
    <fieldset className="ec-domicilio" disabled={ocupado}>
      <section aria-labelledby="ec-contactos" ref={lista}>
        <h3 id="ec-contactos"><Phone size={18} aria-hidden="true" /> ¿A quién llamamos?</h3>
        <div className="ec-domicilio-par">
          <label className="ec-control">Nombre de contacto
            <input name="nombreContacto" autoComplete="name" value={datos.nombreContacto}
              onChange={e => cambiar({ nombreContacto: e.target.value })} placeholder="Nombre y apellido"
              required minLength={2} maxLength={80} />
          </label>
          {movil}
        </div>

        {contactos.map((c, i) => {
          const numero = i + 2;
          const repetido = c.telefono.length === 9 &&
            (c.telefono === telefono || contactos.slice(0, i).some(otro => otro.telefono === c.telefono));
          return (
            <div key={numero} role="group" aria-labelledby={'ec-alterno-' + numero} className="ec-alterno">
              <div className="ec-separar">
                <h4 id={'ec-alterno-' + numero}>Contacto {numero}</h4>
                <button type="button" className="ec-quitar-contacto" onClick={() => quitarContacto(i)}
                  aria-label={'Quitar contacto ' + numero}>
                  <X size={17} aria-hidden="true" /> Quitar
                </button>
              </div>
              <div className="ec-domicilio-par">
                <label className="ec-control">Nombre
                  <input name={'nombreContacto' + numero} autoComplete="off" value={c.nombre}
                    onChange={e => actualizarContacto(i, { nombre: e.target.value })}
                    placeholder="Quién contestará" required={Boolean(c.telefono)} minLength={2} maxLength={80} />
                </label>
                <Celular valor={c.telefono} numero={numero} obligatorio={Boolean(c.nombre.trim())}
                  repetido={repetido} cambiar={valor => actualizarContacto(i, { telefono: valor })} />
              </div>
            </div>
          );
        })}
        <div className="ec-agregar-contacto">
          {contactos.length < 2 && (
            <button type="button" className="ec-secundario" onClick={agregarContacto} ref={agregar}>
              <UserPlus size={18} aria-hidden="true" /> Agregar otro contacto
            </button>
          )}
          <p className="ec-nota">{contactos.length
            ? 'Llamaremos en orden si no contestas. Agrega solo a personas que te hayan dado permiso.'
            : 'Puedes añadir hasta dos personas por si no contestas.'}</p>
        </div>
      </section>

      <section aria-labelledby="ec-destino">
        <h3 id="ec-destino"><MapPin size={19} aria-hidden="true" /> Dirección de entrega</h3>
        <label className="ec-control">Calle y número
          <input name="direccion" autoComplete="address-line1" value={datos.direccion}
            onChange={e => cambiar({ direccion: e.target.value })} required minLength={5} maxLength={180}
            placeholder="Av. Los Rosales 245, dpto. 302" />
        </label>
        <div className="ec-domicilio-par">
          <label className="ec-control">Distrito
            <input name="distrito" autoComplete="address-level3" value={datos.distrito}
              onChange={e => cambiar({ distrito: e.target.value })} placeholder="Ej. Celendín"
              required minLength={2} maxLength={80} />
          </label>
          <label className="ec-control">Provincia (opcional)
            <input name="provincia" autoComplete="address-level2" value={datos.provincia}
              onChange={e => cambiar({ provincia: e.target.value })} minLength={2} maxLength={80}
              placeholder="Omite si no aplica" />
          </label>
        </div>
        <label className="ec-control">Referencia (opcional)
          <input name="referencia" autoComplete="off" value={datos.referencia}
            onChange={e => cambiar({ referencia: e.target.value })} maxLength={180}
            placeholder="Ej. Frente al parque, puerta azul" />
        </label>
        <FotoAdjunta etiqueta="Foto de referencia (opcional)" valor={datos.fotoReferencia}
          onChange={fotoReferencia => cambiar({ fotoReferencia })} limite={5} camara
          onBusyChange={alLeerFoto} disabled={ocupado} />
        <p className="ec-nota ec-cobertura">
          El total incluye solo los productos. Consulta con la tienda la cobertura y el costo de envío antes de pagar.
        </p>
      </section>
    </fieldset>
  );
}
