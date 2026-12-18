import { TabItem, TabKind, TabSummary } from '../../core/api/dining.api';
import { XIconName } from '../../shared/icons/xicons';

/** Textos y cálculos de mesas y cuentas (Fase 12b-2). */

/** Tiempo que lleva abierta: "5 min", "1 h 05". */
export function openFor(openedAt: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(openedAt)) / 60_000));
  if (minutes < 60) {
    return `${minutes} min`;
  }
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Minutos abierta (para el color de la baldosa). */
export function minutesOpen(openedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(openedAt)) / 60_000));
}

export function kindGlyph(kind: TabKind): XIconName {
  return kind === 'TABLE' ? 'tables' : kind === 'TAKEAWAY' ? 'takeaway' : kind === 'NAMED' ? 'customers' : 'delivery';
}

export function kindLabel(kind: TabKind): string {
  return kind === 'TABLE' ? 'Mesa' : kind === 'TAKEAWAY' ? 'Para llevar' : kind === 'NAMED' ? 'Cuenta sin mesa' : 'Domicilio';
}

/**
 * Decisión 400: los pedidos para llevar van con las mesas, como una mesa más (pedido de Esteban, 17 dic 2026); las
 * cuentas sin mesa y los domicilios siguen aparte. Los para llevar, el más viejo primero.
 */
export function splitOthers(others: readonly TabSummary[]): { takeaway: TabSummary[]; rest: TabSummary[] } {
  const takeaway = others.filter((o) => o.kind === 'TAKEAWAY')
    .sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt));
  return { takeaway, rest: others.filter((o) => o.kind !== 'TAKEAWAY') };
}

/** Lo que dice la baldosa de un para llevar: el nombre del cliente o el número de la cuenta. */
export function takeawayName(tab: Pick<TabSummary, 'customerName' | 'number'>): string {
  return tab.customerName?.trim() || `#${tab.number}`;
}

/** "Grande · Shot extra ×2". */
export function itemExtras(item: Pick<TabItem, 'modifiers'>): string {
  return item.modifiers.map((m) => (m.quantity > 1 ? `${m.name} ×${m.quantity}` : m.name)).join(' · ');
}

/** Productos vigentes (sin los quitados). */
export function activeItems(items: readonly TabItem[]): TabItem[] {
  return items.filter((i) => !i.voided);
}

/** Total de una línea con el precio con que se agregó. */
export function itemTotal(item: Pick<TabItem, 'quantity' | 'unitPrice'>): number {
  return Math.round(item.quantity * item.unitPrice);
}

/** Motivos de siempre al quitar un producto de la cuenta: se tocan en vez de escribirlos (pedido de Daniel, 14 dic). */
export const VOID_REASONS: readonly string[] = [
  'El cliente cambió de opinión',
  'Error al tomar el pedido',
  'Pedido repetido',
  'Se acabó el producto',
  'Se demoró mucho',
  'Salió mal preparado',
];

/** Motivos de siempre al cancelar una cuenta completa. */
export const CANCEL_REASONS: readonly string[] = [
  'Se fueron sin pedir',
  'El cliente canceló el pedido',
  'Cuenta abierta por error',
  'No se pudo entregar el domicilio',
];

/**
 * Datos del domicilio que salen impresos en la precuenta, el tiquete y la comanda (pedido de Daniel, 14 dic 2026:
 * solo salía "Domicilio · Daniel"). La nota de la cuenta solo se agrega en un domicilio ("pagará con 50 mil").
 */
export function deliveryLines(d: { kind?: string | null; phone?: string | null; address?: string | null;
  notes?: string | null }, withNotes = true): string[] {
  const lines: string[] = [];
  if (d.address?.trim()) {
    lines.push('Dirección: ' + d.address.trim());
  }
  if (d.phone?.trim()) {
    lines.push('Teléfono: ' + d.phone.trim());
  }
  if (withNotes && d.kind === 'DELIVERY' && d.notes?.trim()) {
    lines.push('Nota: ' + d.notes.trim());
  }
  return lines;
}
