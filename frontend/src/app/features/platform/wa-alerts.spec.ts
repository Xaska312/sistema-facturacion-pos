import { WaConversation } from '../../core/api/whatsapp.api';
import { waBrowserAlerts, waLocalPhone, waSnapshot } from './wa-alerts';

const conv = (id: string, over: Partial<WaConversation> = {}): WaConversation => ({
  id, channel: 'WHATSAPP', phone: '573001112233', waUserId: null, profileName: 'Marta', status: 'BOT',
  lastInboundAt: '2026-12-05T10:00:00Z', leadName: null, leadBusiness: null, leadCity: null, leadNeed: null,
  leadPhone: null, handoffReason: null, handoffAt: null, createdAt: '2026-12-05T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z', lastMessage: 'Hola', customerKind: null, lastScore: null, ...over,
});

describe('wa-alerts (decisión 391)', () => {
  it('does not alert on the first load', () => {
    expect(waBrowserAlerts(null, [conv('a')], 'ALL')).toEqual([]);
  });

  it('alerts a new conversation only when asked for every new one', () => {
    const seen = waSnapshot([conv('a')]);
    const next = [conv('a'), conv('b', { profileName: 'Luis', lastMessage: '¿Cuánto vale?' })];
    expect(waBrowserAlerts(seen, next, 'ALL')).toEqual([{ id: 'b', title: 'Luis escribió por WhatsApp', body: '¿Cuánto vale?' }]);
    expect(waBrowserAlerts(seen, next, 'HANDOFF')).toEqual([]);
    expect(waBrowserAlerts(seen, next, 'OFF')).toEqual([]);
  });

  it('alerts a handoff and a new message to a person, but not more messages with Aska', () => {
    const seen = waSnapshot([conv('a'), conv('b', { status: 'HUMAN' })]);
    const next = [
      conv('a', { status: 'HUMAN', handoffReason: 'Quiere cotizar equipos' }),
      conv('b', { status: 'HUMAN', lastInboundAt: '2026-12-05T10:05:00Z', lastMessage: '¿Me llamas?' }),
    ];
    expect(waBrowserAlerts(seen, next, 'HANDOFF').map((a) => a.title))
      .toEqual(['Marta necesita a una persona', 'Marta escribió de nuevo']);
    expect(waBrowserAlerts(waSnapshot([conv('a')]), [conv('a', { lastInboundAt: '2026-12-05T11:00:00Z' })], 'ALL'))
      .toEqual([]);
  });

  it('a closed conversation that comes back is new again', () => {
    const seen = waSnapshot([conv('a', { status: 'CLOSED' })]);
    expect(waBrowserAlerts(seen, [conv('a', { channel: 'WEB', phone: null, profileName: null, leadName: 'Ana' })], 'ALL'))
      .toEqual([{ id: 'a', title: 'Ana escribió en el chat de xaska.co', body: 'Hola' }]);
  });

  it('shows the phone as people write it', () => {
    expect(waLocalPhone('573001234567')).toBe('300 123 4567');
    expect(waLocalPhone(null)).toBe('');
  });
});
