import { OfflineCatalogItem, Product } from '../../core/api/api.models';
import { money } from './sale-math';

/** Una forma de vender el producto en el POS: la unidad base o una presentación (canasta ×30, caja ×24…). */
export interface PresentationChoice {
  /** null = la unidad base (como lo agrega Vender cuando no se elige). */
  unitId: string | null;
  unitCode: string;
  factor: number;
  /** Precio de la lista General; el servidor lo recalcula con la lista del cliente al agregarlo. */
  price: number;
}

/**
 * Las formas de vender un producto de la cuadrícula o la búsqueda (decisión 402): la unidad y cada presentación, de
 * la más pequeña a la más grande. Vacío si solo se vende por unidad, si es de precio libre o si es una talla.
 */
export function presentationChoices(product: Product): PresentationChoice[] {
  const conversions = (product.conversions ?? []).filter((c) => Number(c.factor) > 0);
  if (conversions.length === 0 || product.openPrice || product.modelId) {
    return [];
  }
  const base = Number(product.salePrice) || 0;
  return [
    { unitId: null, unitCode: product.baseUnitCode ?? 'Unidad', factor: 1, price: base },
    ...conversions
      .map((c): PresentationChoice => ({
        unitId: c.unitId,
        unitCode: c.unitCode ?? 'Presentación',
        factor: Number(c.factor),
        price: Number(c.effectivePrice ?? c.salePrice ?? money(base * Number(c.factor))),
      }))
      .sort((a, b) => a.factor - b.factor),
  ];
}

/** Lo mismo sin internet, con las filas de la copia del catálogo (una por presentación). */
export function offlinePresentationChoices(items: readonly OfflineCatalogItem[], productId: string)
  : PresentationChoice[] {
  const own = items.filter((i) => i.productId === productId);
  if (own.length < 2 || own.some((i) => i.openPrice)) {
    return [];
  }
  return own
    .map((i): PresentationChoice => ({
      unitId: i.factor === 1 ? null : i.unitId,
      unitCode: i.unitCode,
      factor: Number(i.factor),
      price: Number(i.price),
    }))
    .sort((a, b) => a.factor - b.factor);
}

/** "Canasta ×30" en la ventana; la unidad base va sola. */
export function choiceLabel(choice: PresentationChoice): string {
  return choice.factor === 1 ? choice.unitCode : `${choice.unitCode} ×${trimFactor(choice.factor)}`;
}

function trimFactor(factor: number): string {
  return Number.isInteger(factor) ? String(factor) : String(Number(factor.toFixed(4)));
}
