// Este reto solo vive en el estado de la pantalla. Ni el código ni las claves
// se incluyen en la URL o en el almacenamiento del navegador.
export function crearReto(correo, { solicitud, espera, venceEn }) {
  if (!solicitud || !Number.isFinite(espera) || !Number.isFinite(venceEn)) {
    throw new Error('No se pudo iniciar la verificación.');
  }
  const inicio = Date.now();
  return {
    correo, solicitud,
    vence: inicio + venceEn * 1000,
    reenviar: inicio + espera * 1000,
  };
}
