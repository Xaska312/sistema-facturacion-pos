import { Product, ProductModelRow } from '../../core/api/api.models';
import {
  firstName, gridCards, groupSearchResults, initial, looksLikeName, matchesTerm, modelNameOf, pickFromMatches, searchRows, sortedCategories,
} from './pos-cards';

const product = (id: string, name: string, over: Partial<Product> = {}): Product => ({
  id, sku: id.toUpperCase(), name, description: null, categoryId: null, categoryName: null, baseUnitId: 'u',
  baseUnitCode: 'UND', taxId: 't', taxCode: 'IVA19', taxType: 'IVA', taxRate: 19, cost: 0, costLocked: false,
  salePrice: 2500, trackInventory: true, tracksLots: false, active: true, conversions: [], barcodes: [],
  listPrices: [], ...over,
});

const model = (id: string, name: string): ProductModelRow => ({
  id, skuPrefix: id.toUpperCase(), name, categoryName: null, salePrice: 120000, sizeScaleName: 'Calzado Colombia',
  variants: 5, active: true,
});

describe('pos-cards (fase 8d)', () => {
  it('une productos y modelos por nombre, sin tallas sueltas', () => {
    const cards = gridCards(
      [product('a', 'Zapato suelto'), product('b', 'arroz'), product('v', 'Tenis Runner T38', { modelId: 'm' })],
      [model('m', 'Tenis Runner')],
    );
    expect(cards.map((c) => `${c.kind}:${c.name}`)).toEqual(['product:arroz', 'model:Tenis Runner', 'product:Zapato suelto']);
  });

  it('saca el nombre del modelo del de la talla', () => {
    expect(modelNameOf({ name: 'Tenis Runner T38 Negro', variantSize: '38', variantColor: 'Negro' })).toBe('Tenis Runner');
    expect(modelNameOf({ name: 'Camiseta XL', variantSize: 'XL', variantColor: null })).toBe('Camiseta');
    expect(modelNameOf({ name: 'Arroz', variantSize: null, variantColor: null })).toBe('Arroz');
    expect(modelNameOf({ name: 'Renombrado a mano', variantSize: '40', variantColor: null })).toBe('Renombrado a mano');
  });

  it('en la búsqueda junta las tallas de un modelo en una fila', () => {
    const rows = groupSearchResults([
      product('v38', 'Tenis Runner T38', { modelId: 'm', variantSize: '38' }),
      product('x', 'Tenis de mesa'),
      product('v39', 'Tenis Runner T39', { modelId: 'm', variantSize: '39' }),
    ]);
    expect(rows.map((r) => (r.kind === 'model' ? `model:${r.name}:${r.matches}` : `product:${r.product.name}`)))
      .toEqual(['model:Tenis Runner:2', 'product:Tenis de mesa']);
  });

  it('mientras falten páginas, muestra solo hasta el último nombre cargado', () => {
    const products = [product('a', 'Arroz'), product('z', 'Zapato')];
    const models = [model('m', 'Botas'), model('t', 'Tenis Runner')];
    const cutoff = firstName(['Botas', null]);
    expect(gridCards(products, models, cutoff).map((c) => c.name)).toEqual(['Arroz', 'Botas']);
    expect(firstName([null, null])).toBeNull();
  });

  it('la búsqueda por nombre une productos y modelos', () => {
    const rows = searchRows([product('x', 'Tenis de mesa')], [model('m', 'Tenis Runner')]);
    expect(rows.map((r) => `${r.kind}:${r.kind === 'model' ? r.name : r.product.name}`))
      .toEqual(['product:Tenis de mesa', 'model:Tenis Runner']);
  });

  it('toma la inicial de la baldosa saltando signos y en mayúscula', () => {
    expect(initial('gaseosa 400 ml')).toBe('G');
    expect(initial('"ñame" por libra')).toBe('Ñ');
    expect(initial('  3 x 2 jabón')).toBe('3');
    expect(initial('***')).toBe('·');
  });

  describe('buscar por nombre en Vender (decisión 384)', () => {
    it('tells a name from a code', () => {
      expect(looksLikeName('arroz')).toBeTrue();
      expect(looksLikeName('AGUA-600')).toBeTrue();
      expect(looksLikeName('7701234567890')).toBeFalse();
      expect(looksLikeName('3*7701234567890')).toBeFalse();
      expect(looksLikeName('2*AGUA-600')).toBeFalse();
      expect(looksLikeName('a')).toBeFalse();
    });

    it('matches every word in the name or the SKU, without accents or case', () => {
      const rice = product('arr-500', 'Arroz Roa 500 g');
      expect(matchesTerm(rice, 'arroz 500')).toBeTrue();
      expect(matchesTerm(rice, 'ROA')).toBeTrue();
      expect(matchesTerm(product('az', 'Azúcar Manuelita'), 'azucar')).toBeTrue();
      expect(matchesTerm(rice, 'arroz diana')).toBeFalse();
      expect(matchesTerm(rice, 'arr-500')).toBeTrue();
    });

    it('adds the exact SKU or the only match, asks to choose among several, and falls back to the code', () => {
      const a = product('agua-600', 'Agua 600 ml');
      const b = product('agua-1l', 'Agua 1 L');
      expect(pickFromMatches([a, b], 'agua-600')).toEqual({ kind: 'add', product: a });
      expect(pickFromMatches([b], 'agua 1')).toEqual({ kind: 'add', product: b });
      expect(pickFromMatches([a, b], 'agua')).toEqual({ kind: 'choose', count: 2 });
      expect(pickFromMatches([], 'xyz')).toEqual({ kind: 'code' });
      expect(pickFromMatches(null, 'agua')).toEqual({ kind: 'code' });
    });
  });
});

describe('todas las categorías en orden (decisión 400)', () => {
  it('las ordena por nombre, sin importar tildes, mayúsculas ni números', () => {
    const names = sortedCategories([{ name: 'Sopas' }, { name: 'ácidos' }, { name: 'Bebidas' }, { name: 'Combo 10' },
      { name: 'combo 2' }]).map((c) => c.name);
    expect(names).toEqual(['ácidos', 'Bebidas', 'combo 2', 'Combo 10', 'Sopas']);
  });
});
