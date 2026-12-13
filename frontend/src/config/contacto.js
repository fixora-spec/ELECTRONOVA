// Dirección pública de la tienda. Las credenciales de envío se configuran solo en el servidor.
export const correoTienda = 'electronova132@gmail.com';

// El marcador, la búsqueda y la ruta deben señalar el mismo punto.
const punto = encodeURIComponent('-6.8865123,-78.1487511');
export const ubicacionTienda = {
  direccion: 'Celendín, Cajamarca, Perú',
  mapa: 'https://maps.google.com/maps?hl=es&q=' + punto + '&z=18&output=embed',
  enlace: 'https://www.google.com/maps/search/?api=1&query=' + punto,
  ruta: 'https://www.google.com/maps/dir/?api=1&destination=' + punto,
};
