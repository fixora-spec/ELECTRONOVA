/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import numerosPublicos from '../config/whatsapp.publico.json';

const inicial = { ...numerosPublicos, cargando: true };
const WhatsAppContext = createContext(inicial);

export function WhatsAppProvider({ children }) {
  const [numeros, setNumeros] = useState(inicial);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/empresa/whatsapp', { signal: controller.signal, timeout: 10000 })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setNumeros({ consultas: data.consultas, pedidos: data.pedidos, cargando: false });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNumeros({ ...numerosPublicos, cargando: false });
      });
    return () => controller.abort();
  }, []);

  return <WhatsAppContext.Provider value={numeros}>{children}</WhatsAppContext.Provider>;
}

export function telefonoVisible(numero) {
  if (!numero) return '';
  const formatoPeru = /^51(9\d{2})(\d{3})(\d{3})$/.exec(numero);
  return formatoPeru ? `+51 ${formatoPeru[1]} ${formatoPeru[2]} ${formatoPeru[3]}` : `+${numero}`;
}

export const useWhatsApp = () => useContext(WhatsAppContext);
