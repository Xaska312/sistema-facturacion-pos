import { NO_CATEGORY, PriceBookRow, groupByCategory, presentationLabel, rowCode } from './price-book';

function row(name: string, category: string | null, extra: Partial<PriceBookRow> = {}): PriceBookRow {
  return { category, sku: name.toUpperCase(), name, unit: 'UND', barcode: null, price: 1000, listPrice: null,
    openPrice: false, presentations: [], ...extra };
}

describe('price-book (decisión 383)', () => {
  it('groups by category in the order they come, with the ones without category at the end', () => {
    const groups = groupByCategory([row('Agua', 'Bebidas'), row('Gaseosa', 'Bebidas'), row('Arroz', 'Granos'),
      row('Bolsa', null)]);
    expect(groups.map((g) => g.category)).toEqual(['Bebidas', 'Granos', NO_CATEGORY]);
    expect(groups[0].rows.map((r) => r.name)).toEqual(['Agua', 'Gaseosa']);
  });

  it('filters by name, code or barcode without caring about accents', () => {
    const rows = [row('Azúcar 1 kg', 'Granos'), row('Arroz', 'Granos', { barcode: '7701234567890' })];
    expect(groupByCategory(rows, 'azucar')[0].rows.map((r) => r.name)).toEqual(['Azúcar 1 kg']);
    expect(groupByCategory(rows, '770123')[0].rows.map((r) => r.name)).toEqual(['Arroz']);
    expect(groupByCategory(rows, 'leche')).toEqual([]);
  });

  it('labels presentations and prefers the barcode as the printed code', () => {
    expect(presentationLabel({ unit: 'CJ', factor: 24, price: 30000, listPrice: null })).toBe('CJ ×24');
    expect(presentationLabel({ unit: 'KG', factor: 0.5, price: 3000, listPrice: null })).toBe('KG ×0,5');
    expect(rowCode(row('Arroz', null))).toBe('ARROZ');
    expect(rowCode(row('Arroz', null, { barcode: '7701234567890' }))).toBe('7701234567890');
  });
});
