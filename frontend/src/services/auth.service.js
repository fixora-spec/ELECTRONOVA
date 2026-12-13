import api from './api';

// Servicio de autenticación
export const authService = {
  solicitarRegistro: async (datos) => {
    const response = await api.post('/auth/register/codigo', datos, { timeout: 35000 });
    return response.data;
  },

  register: async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  login: async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },

  logout: async () => {
    const response = await api.post('/auth/logout', {}, { timeout: 12000 });
    return response.data;
  },

  refreshToken: async () => {
    const response = await api.post('/auth/refresh');
    return response.data;
  },

  forgotPassword: async (correo) => {
    const response = await api.post('/auth/forgot-password', { correo }, { timeout: 35000 });
    return response.data;
  },

  verificarRecuperacion: async ({ correo, solicitud, pin }) => {
    const response = await api.post('/auth/forgot-password/verificar', { correo, solicitud, pin }, { timeout: 20000 });
    return response.data;
  },

  resetPassword: async ({ correo, permiso, nuevaContrasena }) => {
    const response = await api.post('/auth/reset-password', { correo, permiso, nuevaContrasena }, { timeout: 20000 });
    return response.data;
  },

  checkSession: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },
};
