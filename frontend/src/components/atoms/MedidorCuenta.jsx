import { useId } from 'react';
import './MedidorCuenta.css';

export default function MedidorCuenta({ porcentaje }) {
  const id = useId();
  const valor = Math.max(0, Math.min(100, Math.round(porcentaje)));
  return (
    <svg className="medidor-cuenta" viewBox="0 0 120 120" width="120" height="120"
      role="img" aria-label={valor + '% de oportunidades disponibles'}>
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#30f7d8" />
          <stop offset="100%" stopColor="#22adff" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="59" fill="#092a51" />
      <circle cx="60" cy="60" r="52" fill="none" stroke="#28496b" strokeWidth="7" />
      <circle cx="60" cy="60" r="52" fill="none" stroke={'url(#' + id + ')'} strokeWidth="7"
        strokeDasharray="100" pathLength="100" strokeDashoffset={100 - valor}
        transform="rotate(-90 60 60)" className="medidor-arco" />
      <circle cx="60" cy="60" r="43" fill="none" stroke="#537293" strokeWidth="6" pathLength="100" strokeDasharray=".5 .5" />
      <circle cx="60" cy="60" r="43" fill="none" stroke="#70e9fa" strokeWidth="6" pathLength="100"
        strokeDasharray=".5 .5" transform="rotate(-90 60 60)" strokeOpacity={valor / 100} />
      <text x="60" y="69" fill="#e2fcff" textAnchor="middle" fontSize="25" fontWeight="760">
        {valor}<tspan fill="#63eadd" fontSize="17">%</tspan>
      </text>
    </svg>
  );
}
