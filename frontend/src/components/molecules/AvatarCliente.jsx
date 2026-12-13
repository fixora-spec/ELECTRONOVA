import { useState } from 'react';
import { VisorFoto } from './VerFoto';
import './AvatarCliente.css';

export default function AvatarCliente({ foto, nombre, tamano = 40 }) {
  const [abierto, abrir] = useState(false);
  const [fallo, setFallo] = useState(null);
  const estilo = { '--ac-lado': tamano + 'px' };
  const texto = nombre?.trim() || 'Cliente';
  const titulo = 'Foto de perfil de ' + texto;
  if (!foto || fallo === foto) {
    const iniciales = texto.split(/\s+/).slice(0, 2).map(parte => parte[0]).join('').toUpperCase();
    return <span className="ac-avatar" style={estilo} aria-hidden="true">{iniciales}</span>;
  }
  return (
    <>
      <button type="button" className="ac-avatar" style={estilo}
        onClick={e => { e.stopPropagation(); abrir(true); }}
        aria-label={'Ampliar foto de perfil de ' + texto} aria-haspopup="dialog" title={titulo}>
        <img alt="" src={foto} loading="lazy" onError={() => setFallo(foto)} />
      </button>
      {abierto && <VisorFoto imagen={foto} titulo={titulo} cerrar={() => abrir(false)} />}
    </>
  );
}
