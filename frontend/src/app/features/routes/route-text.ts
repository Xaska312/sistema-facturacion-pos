import { DeliveryRoute, RouteStop, RouteStopResult } from '../../core/api/api.models';
import { StatusKey } from '../../shared/status';
import { formatCop, formatQuantity } from '../../shared/money';
import { whatsAppNumber } from '../credit/credit-text';
import { formatDay } from '../orders/order-text';

/** Textos de las rutas de entrega (decisión 401). */

export const STOP_RESULT: Record<RouteStopResult, { key: StatusKey; label: string }> = {
  PENDING: { key: 'pending', label: 'Por entregar' },
  DELIVERED: { key: 'completed', label: 'Entregado' },
  PARTIAL: { key: 'open', label: 'Entregó una parte' },
  NOT_DELIVERED: { key: 'voided', label: 'No se entregó' },
};

/** Motivos de siempre para "No se entregó". */
export const NOT_DELIVERED_REASONS: readonly string[] = [
  'El cliente no estaba',
  'Estaba cerrado',
  'No lo recibió',
  'No tenía con qué pagar',
  'No alcanzó el tiempo',
];

/** "RUT-3 · Centro · Carlos" para encabezados. */
export function routeTitle(route: Pick<DeliveryRoute, 'number' | 'zone' | 'driverName'>): string {
  return [route.number, route.zone, route.driverName].filter((p) => !!p).join(' · ');
}

/** Lo que falta entregar de la parada: "10 UND Arroz, 5 UND Aceite". */
export function stopItems(stop: RouteStop): string {
  return stop.order.items.filter((i) => !i.delivered)
    .map((i) => `${formatQuantity(i.quantity)} ${i.unitCode} ${i.productName}${i.description ? ' (' + i.description + ')' : ''}`)
    .join(', ');
}

/**
 * Hoja de ruta para el repartidor por WhatsApp: cada parada con cliente, dirección, teléfono, qué lleva y cuánto cobra.
 */
export function routeMessage(route: DeliveryRoute, businessName: string): string {
  const lines = [`*${businessName}* · Ruta ${route.number}`, `${formatDay(route.routeDate)}${route.zone ? ' · ' + route.zone : ''}`, ''];
  for (const stop of route.stops.filter((s) => s.result === 'PENDING')) {
    const o = stop.order;
    lines.push(`*${stop.position}. ${o.customerName}* (${o.number})`);
    if (o.address) {
      lines.push(`📍 ${o.address}`);
    }
    if (o.customerPhone) {
      lines.push(`📞 ${o.customerPhone}`);
    }
    lines.push(`Lleva: ${stopItems(stop)}`);
    lines.push(o.balanceDue > 0 ? `Cobrar: ${formatCop(o.balanceDue)}` : 'Ya está pago');
    if (o.notes) {
      lines.push(`Nota: ${o.notes}`);
    }
    lines.push('');
  }
  lines.push(`Total a cobrar: ${formatCop(route.totals.toCollect)}`);
  return lines.join('\n');
}

/** Enlace para mandar la hoja al celular del repartidor (o elegir el chat si no tiene celular). */
export function routeWhatsAppLink(route: DeliveryRoute, businessName: string): string {
  const number = whatsAppNumber(route.driverPhone);
  const text = encodeURIComponent(routeMessage(route, businessName));
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}
