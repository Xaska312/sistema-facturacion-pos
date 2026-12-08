import { CreditSummary, OrderSummary } from '../../core/api/api.models';
import { formatCop } from '../../shared/money';

/** Lo que lleva el día: la ganancia solo llega a quien ve reportes (reports:read) y si hay costos cargados. */
export interface TodayFigures {
  total: number;
  count: number;
  /** null si no puede ver la ganancia o si los productos vendidos no tienen costo (sería igual a lo vendido). */
  profit: number | null;
}

/**
 * La frase de la baldosa grande del inicio (decisión 387). Con ganancia: "Hoy: vendiste $X · ganaste $Y", lo que
 * más le importa al dueño, arriba y sin entrar a Reportes.
 */
export function todayHeadline(t: TodayFigures | null): string | null {
  if (!t) {
    return null;
  }
  if (t.count === 0) {
    return 'Aún no hay ventas hoy';
  }
  if (t.profit !== null) {
    return `Hoy: vendiste ${formatCop(t.total)} · ganaste ${formatCop(t.profit)}`;
  }
  return `Hoy vas en ${formatCop(t.total)} · ${t.count} ${t.count === 1 ? 'venta' : 'ventas'}`;
}

/** La ganancia del resumen solo cuenta si hubo costo: sin costos sería igual a lo vendido y engañaría. */
export function profitOrNull(summary: { cost: number; profit: number }): number | null {
  return summary.cost > 0 ? summary.profit : null;
}

/** La baldosa de fiados solo aparece si el negocio fía (hay saldo o clientes con cuenta). */
export function usesCredit(s: CreditSummary): boolean {
  return s.customers > 0 || s.totalBalance > 0;
}

/** La baldosa de pedidos solo aparece si el negocio toma pedidos (hay alguno abierto). */
export function usesOrders(s: OrderSummary): boolean {
  return s.open > 0 || s.overdue > 0 || s.dueToday > 0 || s.dueSoon > 0;
}
