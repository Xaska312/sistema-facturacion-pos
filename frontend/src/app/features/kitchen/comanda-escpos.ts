import { KitchenTicket, TicketItem } from '../../core/api/kitchen.api';
import { EscPos, columns, wrap } from '../../core/printing/escpos';
import { formatQuantity } from '../../shared/money';
import { deliveryLines } from '../dining/dining-labels';

/**
 * Comanda directa a la impresora térmica con XASKA Impresora (decisión 403): lo mismo que la comanda en HTML de la
 * decisión 270, pero sin la ventana de impresión de Windows, para que en la hora pico no haya que tocar "Imprimir" en
 * cada comanda. Letra grande para los productos y el término destacado entre asteriscos.
 */
export function comandaBytes(tickets: readonly KitchenTicket[], width: 58 | 80, plain: boolean): Uint8Array {
  const w = columns(width);
  const out = new EscPos(plain);
  for (const t of tickets) {
    ticketInto(out, t, w);
  }
  return out.build();
}

function ticketInto(out: EscPos, t: KitchenTicket, w: number): void {
  const half = Math.floor(w / 2);
  out.align('left').bold(true).big(true, true);
  out.lines(wrap(`${t.stationName.toUpperCase()} #${t.number}`, half));
  out.lines(wrap(t.tabLabel + (t.guests ? ` · ${t.guests} pers.` : ''), half));
  out.big(false).bold(false);
  for (const line of deliveryLines(t, false)) {
    out.bold(true).lines(wrap(line, w)).bold(false);
  }
  out.line([time(t.sentAt), t.sentByName].filter(Boolean).join(' · '));
  if (t.printCount > 1) {
    out.align('center').bold(true).line(`*** COPIA ${t.printCount} ***`).bold(false).align('left');
  }
  if (t.type === 'VOID') {
    out.align('center').bold(true).big(true, true).lines(wrap('ANULACIÓN', half)).big(false)
      .line(`de la comanda #${t.voidOfNumber ?? ''}`).bold(false).align('left');
    out.rule(w);
    for (const item of t.items) {
      out.bold(true).big(true).lines(wrap(`NO PREPARAR: ${formatQuantity(item.quantity)} ${item.name.toUpperCase()}`, w))
        .big(false).bold(false);
      const extras = item.modifiers.map((m) => m.name).join(', ');
      if (extras) {
        out.lines(wrap('   ' + extras, w));
      }
    }
  } else {
    out.rule(w);
    for (const item of t.items) {
      itemInto(out, item, w);
    }
  }
  if (t.notes) {
    out.rule(w).bold(true).lines(wrap('Nota: ' + t.notes, w)).bold(false);
  }
  out.line().cut();
}

function itemInto(out: EscPos, item: TicketItem, w: number): void {
  const qty = formatQuantity(item.quantity);
  if (item.voided) {
    out.lines(wrap(`ANULADO: ${qty} ${item.name}`, w));
    return;
  }
  out.bold(true).big(true).lines(wrap(`${qty} ${item.name.toUpperCase()}`, w)).big(false);
  for (const m of item.modifiers) {
    const times = m.quantity > 1 ? ` x${m.quantity}` : '';
    out.lines(wrap(m.highlight
      ? `   ** ${m.groupName.toUpperCase()}: ${m.name.toUpperCase()}${times} **`
      : `   + ${m.name}${times}`, w));
  }
  if (item.note) {
    out.lines(wrap('   * ' + item.note, w));
  }
  out.bold(false);
}

function time(at: string): string {
  return new Date(at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}
