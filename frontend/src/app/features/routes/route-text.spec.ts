import { DeliveryRoute, Order, RouteStop } from '../../core/api/api.models';
import { routeMessage, routeWhatsAppLink, stopItems } from './route-text';

function order(partial: Partial<Order>): Order {
  return {
    id: 'o1', number: 'PED-1', status: 'OPEN', customerId: 'c1', customerName: 'Tienda La Esquina',
    customerDocument: 'CC 1', customerPhone: '3001234567', dueDate: '2026-12-18', overdue: false,
    address: 'Calle 5 # 3-10', notes: null, total: 100000, deliveredTotal: 0, pendingTotal: 100000, deposited: 0,
    depositAvailable: 0, balanceDue: 100000, createdByName: null, createdAt: '', deliveredAt: null, cancelledAt: null,
    cancelReason: null, payments: [], pendingTaxBase: 0, pendingIva: 0, routeId: 'r1', routeNumber: 'RUT-1',
    items: [
      { id: 'i1', lineNo: 1, productId: 'p1', sku: 'A', productName: 'Arroz', unitCode: 'UND', description: null,
        width: null, length: null, quantity: 10, unitPrice: 10000, total: 100000, delivered: false, saleId: null,
        saleNumber: null, deliveredAt: null, taxBase: 84034, iva: 15966 },
      { id: 'i2', lineNo: 2, productId: 'p2', sku: 'B', productName: 'Aceite', unitCode: 'UND', description: null,
        width: null, length: null, quantity: 2, unitPrice: 20000, total: 40000, delivered: true, saleId: 's',
        saleNumber: 'V-1', deliveredAt: '', taxBase: null, iva: null },
    ],
    ...partial,
  };
}

function stop(result: RouteStop['result'], o: Order = order({})): RouteStop {
  return { id: 's1', position: 1, result, note: null, settledAt: null, saleNumbers: [], order: o };
}

function route(stops: RouteStop[], driverPhone: string | null = '3105551234'): DeliveryRoute {
  return {
    id: 'r1', number: 'RUT-1', status: 'OPEN', routeDate: '2026-12-18', zone: 'Centro', driverName: 'Carlos',
    driverPhone, notes: null, createdByName: null, createdAt: '', closedByName: null, closedAt: null, stops,
    totals: { stops: stops.length, delivered: 0, partial: 0, notDelivered: 0, pending: stops.length,
      toCollect: 100000, deliveredValue: 0, cash: 0, methods: [] },
  };
}

describe('route-text', () => {
  it('lists only what is still pending of the order', () => {
    expect(stopItems(stop('PENDING'))).toBe('10 UND Arroz');
  });

  it('builds the route sheet message with the pending stops only', () => {
    const text = routeMessage(route([stop('PENDING'), { ...stop('NOT_DELIVERED'), id: 's2', position: 2 }]), 'Distri');
    expect(text).toContain('Ruta RUT-1');
    expect(text).toContain('*1. Tienda La Esquina* (PED-1)');
    expect(text).toContain('Calle 5 # 3-10');
    expect(text).toContain('Lleva: 10 UND Arroz');
    expect(text).not.toContain('*2.');
    expect(text).toContain('Total a cobrar');
  });

  it('sends the sheet to the driver phone, or lets the user pick a chat', () => {
    expect(routeWhatsAppLink(route([]), 'X')).toMatch(/^https:\/\/wa\.me\/573105551234\?text=/);
    expect(routeWhatsAppLink(route([], null), 'X')).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});
