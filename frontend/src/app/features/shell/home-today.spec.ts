import { formatCop } from '../../shared/money';
import { profitOrNull, todayHeadline, usesCredit, usesOrders } from './home-today';

describe('home-today (decisión 387)', () => {
  it('says how much was sold and earned today when the profit is known', () => {
    expect(todayHeadline({ total: 250000, count: 12, profit: 60000 }))
      .toBe(`Hoy: vendiste ${formatCop(250000)} · ganaste ${formatCop(60000)}`);
  });

  it('falls back to sales count without profit, and to a plain line without sales', () => {
    expect(todayHeadline({ total: 8000, count: 1, profit: null })).toBe(`Hoy vas en ${formatCop(8000)} · 1 venta`);
    expect(todayHeadline({ total: 0, count: 0, profit: 0 })).toBe('Aún no hay ventas hoy');
    expect(todayHeadline(null)).toBeNull();
  });

  it('hides the profit when the products sold have no cost', () => {
    expect(profitOrNull({ cost: 0, profit: 50000 })).toBeNull();
    expect(profitOrNull({ cost: 30000, profit: 20000 })).toBe(20000);
  });

  it('shows the credit and orders tiles only for businesses that use them', () => {
    const credit = { totalBalance: 0, customers: 0, upTo30Days: 0, from31To60Days: 0, over60Days: 0, overLimit: 0 };
    expect(usesCredit(credit)).toBeFalse();
    expect(usesCredit({ ...credit, customers: 1 })).toBeTrue();
    const orders = { open: 0, overdue: 0, dueToday: 0, dueSoon: 0, balanceDue: 0 };
    expect(usesOrders(orders)).toBeFalse();
    expect(usesOrders({ ...orders, open: 2 })).toBeTrue();
  });
});
