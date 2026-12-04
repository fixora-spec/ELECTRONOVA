import { useWhatsApp } from '../../context/WhatsAppContext';
import './BotonWhatsApp.css';

export default function BotonWhatsApp() {
  const { consultas } = useWhatsApp();
  if (!consultas) return null;

  return (
    <a
      className="boton-whatsapp-flotante"
      href={`https://wa.me/${consultas}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Consultar por WhatsApp (abre una nueva ventana)"
      title="Consultar por WhatsApp"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M20.52 3.45A11.83 11.83 0 0 0 12.07 0C5.49 0 .14 5.35.14 11.93c0 2.1.55 4.15 1.6 5.96L.04 24l6.32-1.66a11.9 11.9 0 0 0 5.71 1.46h.01C18.65 23.8 24 18.45 24 11.87c0-3.18-1.24-6.17-3.48-8.42Zm-8.45 18.33c-1.77 0-3.5-.47-5.02-1.37l-.36-.22-3.75.99 1-3.65-.24-.38a9.87 9.87 0 0 1-1.51-5.22c0-5.47 4.44-9.91 9.9-9.91a9.84 9.84 0 0 1 7 2.9 9.84 9.84 0 0 1 2.89 7.01c0 5.45-4.45 9.85-9.91 9.85Zm5.43-7.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.34.22-.64.07-.3-.15-1.26-.46-2.4-1.48a8.98 8.98 0 0 1-1.67-2.08c-.18-.3-.02-.46.13-.61l.45-.52c.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.59-.48-.51-.67-.52h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.09 4.49.71.3 1.27.49 1.7.62.72.23 1.37.2 1.89.12.57-.09 1.76-.72 2.01-1.42.25-.7.25-1.29.18-1.42-.08-.12-.28-.2-.58-.35Z"/>
      </svg>
    </a>
  );
}
