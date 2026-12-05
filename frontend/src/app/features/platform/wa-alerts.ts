import { WaAlertEvents, WaConversation, WaStatus } from '../../core/api/whatsapp.api';
import { waName } from './whatsapp-text';

/** Lo que se sabía de cada conversación en el refresco anterior de la consola. */
export interface WaSeen {
  status: WaStatus;
  lastInboundAt: string | null;
}

export interface WaBrowserAlert {
  id: string;
  title: string;
  body: string;
}

export function waSnapshot(list: readonly WaConversation[]): Map<string, WaSeen> {
  return new Map(list.map((c) => [c.id, { status: c.status, lastInboundAt: c.lastInboundAt }]));
}

/**
 * Avisos del navegador con la consola abierta (decisión 391), comparando con el refresco anterior: una conversación
 * nueva (o que vuelve tras cerrarse) solo con "cada conversación nueva"; la que pasó a una persona, y el cliente que
 * escribe de nuevo a una persona, salvo con los avisos apagados. En la primera carga no avisa de nada.
 */
export function waBrowserAlerts(seen: Map<string, WaSeen> | null, list: readonly WaConversation[],
                                events: WaAlertEvents): WaBrowserAlert[] {
  if (seen === null || events === 'OFF') {
    return [];
  }
  const out: WaBrowserAlert[] = [];
  for (const c of list) {
    const before = seen.get(c.id);
    const where = c.channel === 'WEB' ? 'en el chat de xaska.co' : 'por WhatsApp';
    const body = c.lastMessage ?? '';
    if (!before || (before.status === 'CLOSED' && c.status !== 'CLOSED')) {
      if (events === 'ALL' && c.status !== 'CLOSED') {
        out.push({ id: c.id, title: `${waName(c)} escribió ${where}`, body });
      } else if (c.status === 'HUMAN') {
        out.push({ id: c.id, title: `${waName(c)} necesita a una persona`, body: c.handoffReason ?? body });
      }
    } else if (c.status === 'HUMAN' && before.status !== 'HUMAN') {
      out.push({ id: c.id, title: `${waName(c)} necesita a una persona`, body: c.handoffReason ?? body });
    } else if (c.status === 'HUMAN' && c.lastInboundAt !== before.lastInboundAt) {
      out.push({ id: c.id, title: `${waName(c)} escribió de nuevo`, body });
    }
  }
  return out;
}

const BROWSER_KEY = 'xaska.wa.browserAlerts';

/** Los avisos del navegador son de este equipo: se guardan aquí, no en la cuenta. */
export function loadBrowserAlerts(): boolean {
  try {
    return globalThis.localStorage?.getItem(BROWSER_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveBrowserAlerts(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(BROWSER_KEY, on ? '1' : '0');
  } catch {
    // Sin almacenamiento (modo privado): queda solo para esta visita.
  }
}

/** Celular como lo escribe una persona: 573001234567 se muestra 300 123 4567. */
export function waLocalPhone(phone: string | null): string {
  if (!phone) {
    return '';
  }
  const local = phone.startsWith('57') && phone.length === 12 ? phone.slice(2) : phone;
  return local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : local;
}
