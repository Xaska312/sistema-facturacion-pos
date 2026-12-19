import { OfflineCatalogItem, Product } from '../../core/api/api.models';
import { choiceLabel, offlinePresentationChoices, presentationChoices } from './presentation-choice';

function beer(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', name: 'Cerveza Águila', baseUnitCode: 'UND', salePrice: 3000, openPrice: false, modelId: null,
    conversions: [
      { unitId: 'six', unitCode: 'SIX', factor: 6, salePrice: null, effectivePrice: null },
      { unitId: 'can', unitCode: 'CANASTA', factor: 30, salePrice: 80000, effectivePrice: 80000 },
    ],
    ...overrides,
  } as unknown as Product;
}

function row(unitId: string, unitCode: string, factor: number, price: number): OfflineCatalogItem {
  return { productId: 'p1', unitId, unitCode, factor, price, openPrice: false } as OfflineCatalogItem;
}

describe('presentationChoices (decisión 402)', () => {
  it('ofrece la unidad y cada presentación, de menor a mayor, con su precio o base × factor', () => {
    expect(presentationChoices(beer())).toEqual([
      { unitId: null, unitCode: 'UND', factor: 1, price: 3000 },
      { unitId: 'six', unitCode: 'SIX', factor: 6, price: 18000 },
      { unitId: 'can', unitCode: 'CANASTA', factor: 30, price: 80000 },
    ]);
  });

  it('no pregunta si solo se vende por unidad, si es precio libre o si es una talla', () => {
    expect(presentationChoices(beer({ conversions: [] }))).toEqual([]);
    expect(presentationChoices(beer({ conversions: undefined as never }))).toEqual([]);
    expect(presentationChoices(beer({ openPrice: true }))).toEqual([]);
    expect(presentationChoices(beer({ modelId: 'm1' }))).toEqual([]);
  });

  it('sin internet usa las filas de la copia del catálogo', () => {
    const items = [row('can', 'CANASTA', 30, 80000), row('und', 'UND', 1, 3000), { ...row('x', 'UND', 1, 1), productId: 'p2' }];
    expect(offlinePresentationChoices(items, 'p1')).toEqual([
      { unitId: null, unitCode: 'UND', factor: 1, price: 3000 },
      { unitId: 'can', unitCode: 'CANASTA', factor: 30, price: 80000 },
    ]);
    expect(offlinePresentationChoices([row('und', 'UND', 1, 3000)], 'p1')).toEqual([]);
  });

  it('muestra cuántas unidades trae la presentación', () => {
    expect(choiceLabel({ unitId: null, unitCode: 'UND', factor: 1, price: 0 })).toBe('UND');
    expect(choiceLabel({ unitId: 'can', unitCode: 'CANASTA', factor: 30, price: 0 })).toBe('CANASTA ×30');
    expect(choiceLabel({ unitId: 'k', unitCode: 'BULTO', factor: 12.5, price: 0 })).toBe('BULTO ×12.5');
  });
});
