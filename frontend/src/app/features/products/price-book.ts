import { PriceBook, PriceBookPresentation, PriceBookRow } from '../../core/api/catalog.api';

export type { PriceBook, PriceBookPresentation, PriceBookRow };

/* Lista de precios para imprimir (decisión 383): el libro de precios del mostrador para cuando se va la luz. */

export interface PriceBookGroup {
  category: string;
  rows: PriceBookRow[];
}

export const NO_CATEGORY = 'Sin categoría';

/** Agrupa por categoría en el orden en que llegan (el servidor ya ordena por categoría y nombre). */
export function groupByCategory(rows: readonly PriceBookRow[], search = ''): PriceBookGroup[] {
  const term = normalize(search);
  const groups = new Map<string, PriceBookRow[]>();
  for (const row of rows) {
    if (term && !normalize(`${row.name} ${row.sku} ${row.barcode ?? ''}`).includes(term)) {
      continue;
    }
    const key = row.category ?? NO_CATEGORY;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([category, list]) => ({ category, rows: list }));
}

/** "Caja ×24" para una presentación. */
export function presentationLabel(p: PriceBookPresentation): string {
  return `${p.unit} ×${formatFactor(p.factor)}`;
}

/** El código que se imprime: el de barras si lo tiene (es el que se busca en el empaque), si no el SKU. */
export function rowCode(row: PriceBookRow): string {
  return row.barcode ?? row.sku;
}

function formatFactor(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
