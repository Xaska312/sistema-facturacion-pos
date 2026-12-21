import { KitchenTicket } from '../../core/api/kitchen.api';
import { comandaBytes } from './comanda-escpos';
import { autoPrintable, loadPrinterConfig, savePrinterConfig } from './kitchen-printer';

function ticket(n: number, sentAt: string): KitchenTicket {
  return {
    id: 't' + n, number: n, branchId: 'b', tabId: 'tab', tabLabel: 'Mesa 4', kind: 'TABLE', guests: 2, notes: null,
    phone: null, address: null, stationId: 's', stationName: 'Cocina', sentAt, sentById: null, sentByName: 'Ana',
    status: 'NEW', printCount: 1, type: 'ORDER', voidOfNumber: null, preparingAt: null, readyAt: null,
    items: [{ id: 'i', name: 'Hamburguesa', quantity: 2, note: 'sin cebolla', voided: false, prepared: false,
      modifiers: [{ groupName: 'Término', name: 'Medio', quantity: 1, highlight: true }] }],
  };
}

describe('Impresión sola de comandas (decisión 403)', () => {
  const old = ticket(1, '2026-12-21T12:00:00Z');
  const fresh = ticket(2, '2026-12-21T12:10:00Z');

  it('prints everything when on and never switched', () => {
    expect(autoPrintable({ branchId: null, stationIds: ['s'] }, [old, fresh]).map((t) => t.number)).toEqual([1, 2]);
  });

  it('prints nothing when off', () => {
    expect(autoPrintable({ branchId: null, stationIds: ['s'], auto: false }, [old, fresh])).toEqual([]);
  });

  it('after switching back on, skips what piled up while it was off', () => {
    const config = { branchId: null, stationIds: ['s'], auto: true, autoSince: '2026-12-21T12:05:00Z' };
    expect(autoPrintable(config, [old, fresh]).map((t) => t.number)).toEqual([2]);
  });

  it('keeps the switch with the stations in this browser (on by default)', () => {
    savePrinterConfig('tenant-x', { branchId: 'b', stationIds: ['s'], auto: false, autoSince: null });
    expect(loadPrinterConfig('tenant-x')?.auto).toBeFalse();
    localStorage.setItem('pos.kitchenPrinter.tenant-x', JSON.stringify({ branchId: 'b', stationIds: ['s'] }));
    expect(loadPrinterConfig('tenant-x')?.auto).toBeTrue();
    savePrinterConfig('tenant-x', null);
  });

  it('builds the comanda for the thermal printer without the Windows dialog', () => {
    const text = new TextDecoder('latin1').decode(comandaBytes([fresh], 80, true));
    expect(text).toContain('COCINA #2');
    expect(text).toContain('2 HAMBURGUESA');
    expect(text).toContain('** TERMINO: MEDIO **');
    expect(text).toContain('* sin cebolla');
    const voided = new TextDecoder('latin1').decode(comandaBytes([{ ...fresh, type: 'VOID', voidOfNumber: 1 }], 58, true));
    expect(voided).toContain('ANULACION');
    expect(voided).toContain('NO PREPARAR: 2 HAMBURGUESA');
  });
});
