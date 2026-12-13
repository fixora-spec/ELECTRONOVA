import axios from 'axios';
import logo from '../assets/logo.png';

const fotosLocales = new Set(import.meta.env.FOTOS_CATALOGO);
export const fotoDisponible = url => !url?.startsWith('/catalogo/') || fotosLocales.has(url);

// Resolución de URL del servidor
const resolveBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
  // La ficha compartida también debe funcionar cuando la API pública usa otro dominio o prefijo.
  if (import.meta.env.PROD) return envUrl || '/api';
  if (envUrl?.startsWith('/')) return envUrl;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    try {
      const parsed = envUrl ? new URL(envUrl) : null;
      const port = parsed?.port || '3000';
      const protocol = parsed?.protocol || window.location.protocol || 'http:';
      return `${protocol}//${window.location.hostname}:${port}`;
    } catch {
      return `http://${window.location.hostname}:3000`;
    }
  }
  return envUrl || 'http://localhost:3000';
};

export const API_BASE_URL = resolveBaseUrl();

// Utilidades de resolución de imágenes
export const resolveImageUrl = (url, fallback = 'https://via.placeholder.com/300') => {
  if (!url) return fallback;
  // Las imágenes incluidas con la tienda se publican en el mismo origen que Vite.
  if (/^\/catalogo\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(url)) return fotoDisponible(url) ? url : logo;
  if (url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:image')) {
    return url;
  }
  return url.startsWith('/') ? `${API_BASE_URL}${url}` : `${API_BASE_URL}/${url}`;
};

export const getProductoImagen = (prod, fallback = 'https://via.placeholder.com/300') => {
  if (prod?.imagenes && prod.imagenes.length > 0) {
    return resolveImageUrl(prod.imagenes[0].ubicacion, fallback);
  }
  if (prod?.imagenPrincipal) {
    return resolveImageUrl(prod.imagenPrincipal, fallback);
  }
  return fallback;
};

// Instancia e interceptores Axios
const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// El navegador administra las cookies HttpOnly. No se leen ni guardan JWT en JS.
let renovacion = null;
api.interceptors.response.use(
  response => response,
  async error => {
    if (error.response?.status === 403) {
      // Las descargas solicitan Blob también cuando la respuesta es un error JSON.
      let datos = error.response.data;
      if (datos instanceof Blob && datos.type.includes('json') && datos.size < 32768) {
        try { datos = JSON.parse(await datos.text()); } catch { /* Se conserva el error original. */ }
      }
      if (datos?.code === 'CUENTA_BLOQUEADA') {
        window.dispatchEvent(new CustomEvent('electronova:cuenta-bloqueada', { detail: datos }));
      }
    }
    const original = error.config;
    if (!original || original._retry || error.response?.status !== 401 ||
        original.url === '/mensajes/soporte' ||
        /^\/auth\/(login|register|refresh|logout)/.test(original.url || '')) throw error;
    original._retry = true;
    try {
      renovacion ??= api.post('/auth/refresh', {}).finally(() => { renovacion = null; });
      await renovacion;
    } catch (fallo) {
      if ([401, 403].includes(fallo.response?.status)) {
        window.dispatchEvent(new Event('electronova:sesion-cerrada'));
      }
      throw fallo;
    }
    return api(original);
  },
);

export default api;
