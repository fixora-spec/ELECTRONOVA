import './InsigniaPedidos.css';

export function InsigniaPedidos({ total, pagados = 0, anulados = 0 }) {
  if (!total) return null;
  const mixto = pagados > 0 && anulados > 0;
  const tipo = mixto ? 'mixta' : pagados ? 'pagada' : 'pendiente';
  const detalle = pagados || anulados
    ? [pagados > 0 && ('Pagos confirmados (' + pagados + ')'), anulados > 0 && ('Anulaciones (' + anulados + ')')].filter(Boolean).join(' · ')
    : undefined;
  return (
    <span key={tipo + total} className={'avisos-pedidos avisos-' + tipo} aria-hidden="true" title={detalle}>
      {total > 99 ? '99+' : total}
    </span>
  );
}

export function ResumenAvisos({ total, pagados = 0, anulados = 0 }) {
  return (
    <span className="avisos-lectura" id="avisos-lectura" role="status" aria-atomic="true">
      {total > 0 && (total === 1 ? 'Un pedido con novedades sin leer.' : total + ' pedidos con novedades sin leer.')}
      {pagados > 0 && ' Pagos confirmados (' + pagados + ').'}
      {anulados > 0 && ' Pedidos anulados (' + anulados + ').'}
    </span>
  );
}
