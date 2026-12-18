import { KitchenTicket, TicketStatus } from '../../core/api/kitchen.api';

/** Textos de los estados de la comanda (Fase 12b-4). */
export const TICKET_STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  NEW: 'Nueva',
  PREPARING: 'Preparando',
  READY: 'Lista',
  DELIVERED: 'Entregada',
};

export function ticketStatusLabel(status: TicketStatus): string {
  return TICKET_STATUS_LABELS[status] ?? status;
}

/** Minutos desde que salió (para el color de la tarjeta en la pantalla de cocina). */
export function minutesSince(at: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 60_000));
}

/** A tiempo (menos de 10 min), demorada (10 a 19) o atrasada (20 o más). */
export function urgency(at: string, now: Date = new Date()): 'ok' | 'late' | 'overdue' {
  const minutes = minutesSince(at, now);
  return minutes >= 20 ? 'overdue' : minutes >= 10 ? 'late' : 'ok';
}

/** Productos de la comanda por preparar (sin los anulados) y cuántos ya están listos (decisión 400). */
export function preparedProgress(ticket: KitchenTicket): { done: number; total: number } {
  const live = ticket.items.filter((i) => !i.voided);
  return { done: live.filter((i) => i.prepared).length, total: live.length };
}

/**
 * Marca (o desmarca) un producto listo y calcula el estado como lo hace el servidor: el primero pasa la comanda a
 * Preparando, con todos queda Lista y desmarcar uno de una Lista la devuelve a Preparando. Sirve para verlo de una vez.
 */
export function withPrepared(ticket: KitchenTicket, itemId: string, prepared: boolean): KitchenTicket {
  const next = { ...ticket, items: ticket.items.map((i) => (i.id === itemId && !i.voided ? { ...i, prepared } : i)) };
  const { done, total } = preparedProgress(next);
  const status: TicketStatus = done === 0 ? (ticket.status === 'NEW' ? 'NEW' : 'PREPARING')
    : done === total ? 'READY' : 'PREPARING';
  return { ...next, status };
}
