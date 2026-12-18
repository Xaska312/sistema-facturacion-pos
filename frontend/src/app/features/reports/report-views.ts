import { SalesReportRow } from '../../core/api/api.models';
import { CsvReport } from '../../core/api/reports.api';

export type ReportTab =
  | 'summary'
  | 'days'
  | 'branches'
  | 'sellers'
  | 'payments'
  | 'products'
  | 'categories'
  | 'taxes'
  | 'inventory'
  | 'slow';

/** Días que se ofrecen en "Sin rotación" (decisión 254). */
export const SLOW_DAYS = [30, 60, 90, 180] as const;
export const DEFAULT_SLOW_DAYS = 90;

/** Días válidos desde la URL (?dias=60); cualquier otro valor vuelve al de siempre. */
export function slowDaysFrom(raw: string | null): number {
  const value = Number(raw);
  return (SLOW_DAYS as readonly number[]).includes(value) ? value : DEFAULT_SLOW_DAYS;
}

/** CSV que corresponde a cada pestaña (en el resumen: las ventas una por una). */
export function csvFor(tab: ReportTab, productOrder: 'total' | 'quantity', slowDays: number = DEFAULT_SLOW_DAYS):
  { report: CsvReport; extra: Record<string, string | number | null> } {
  switch (tab) {
    case 'summary':
      return { report: 'sales', extra: {} };
    case 'days':
      return { report: 'sales/by-day', extra: {} };
    case 'branches':
      return { report: 'sales/by-branch', extra: {} };
    case 'sellers':
      return { report: 'sales/by-seller', extra: {} };
    case 'payments':
      return { report: 'sales/by-payment-method', extra: {} };
    case 'products':
      return { report: 'products', extra: { orderBy: productOrder } }; // el CSV trae todos (QA DIN-5)
    case 'categories':
      return { report: 'categories', extra: {} };
    case 'taxes':
      return { report: 'taxes', extra: {} };
    case 'inventory':
      return { report: 'inventory/valuation', extra: {} };
    case 'slow':
      return { report: 'inventory/slow-movers', extra: { days: slowDays } };
  }
}

/** Totales de filas agrupadas (por día, sucursal o vendedor); el margen es utilidad / base. */
export function salesTotals(rows: readonly SalesReportRow[]): {
  total: number;
  salesCount: number;
  profit: number;
  cost: number;
  marginPercent: number;
} {
  const sum = (pick: (row: SalesReportRow) => number): number => rows.reduce((acc, row) => acc + pick(row), 0);
  const subtotal = sum((r) => r.subtotal);
  const profit = sum((r) => r.profit);
  return {
    total: sum((r) => r.total),
    salesCount: sum((r) => r.salesCount),
    profit,
    cost: sum((r) => r.cost),
    marginPercent: subtotal > 0 ? Math.round((profit / subtotal) * 10000) / 100 : 0,
  };
}

/**
 * Cuándo cuentan los pedidos en el resumen (decisión 398, pedido de una clienta con marmolería): al entregarlos (como
 * siempre: la entrega es la venta) o en el mes en que se pagan (anticipos el día que entran; lo que falta, el día de
 * la entrega). Se recuerda en el equipo.
 */
export type OrdersBasis = 'delivered' | 'paid';
const ORDERS_BASIS_KEY = 'xaska.reports.orders-basis';

export function loadOrdersBasis(): OrdersBasis {
  try {
    return globalThis.localStorage?.getItem(ORDERS_BASIS_KEY) === 'paid' ? 'paid' : 'delivered';
  } catch {
    return 'delivered';
  }
}

export function saveOrdersBasis(basis: OrdersBasis): void {
  try {
    globalThis.localStorage?.setItem(ORDERS_BASIS_KEY, basis);
  } catch {
    // Sin almacenamiento (modo privado): vale mientras la pestaña siga abierta.
  }
}

/** Total de ventas del resumen según cuándo cuentan los pedidos. */
export function summaryTotal(s: { total: number; paidTotal: number }, basis: OrdersBasis): number {
  return basis === 'paid' ? s.paidTotal : s.total;
}
