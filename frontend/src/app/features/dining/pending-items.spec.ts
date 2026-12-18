import {
  TAKEAWAY_MARK, addPending, isTakeawayNote, noteWithoutTakeaway, pendingTotal, stepPending, toItemInputs, togglePendingTakeaway,
  withTakeawayNote,
} from './pending-items';

const burger = { productId: 'h', unitId: 'u', name: 'Hamburguesa', quantity: 1, basePrice: 18000, openPrice: false,
  modifiers: [] as { optionId: string; groupName: string; name: string; quantity: number; price: number }[], note: '' };

describe('pedido por agregar a la cuenta (Fase 12b-2)', () => {
  it('suma el mismo producto y separa otras adiciones o nota', () => {
    let list = addPending([], burger);
    list = addPending(list, burger);
    list = addPending(list, { ...burger, note: 'sin cebolla' });
    list = addPending(list, { ...burger, modifiers: [{ optionId: 't', groupName: 'Extras', name: 'Tocineta', quantity: 1, price: 3000 }] });
    expect(list.map((p) => p.quantity)).toEqual([2, 1, 1]);
    expect(pendingTotal(list)).toBe(18000 * 3 + 21000);
  });

  it('baja hasta quitar y arma lo que se envía', () => {
    let list = addPending([], { ...burger, note: 'sin cebolla' });
    list = addPending(list, { ...burger, productId: 'v', name: 'Varios', openPrice: true, basePrice: 7000 });
    expect(stepPending(list, list[0].key, -1).length).toBe(1);
    expect(toItemInputs(list)).toEqual([
      { productId: 'h', unitId: 'u', quantity: 1, note: 'sin cebolla' },
      { productId: 'v', unitId: 'u', quantity: 1, unitPrice: 7000 },
    ]);
  });
});

describe('para llevar desde una mesa (decisión 400)', () => {
  it('pone y quita la marca al comienzo de la nota, sin pasarse de 140 letras', () => {
    expect(withTakeawayNote('', true)).toBe(TAKEAWAY_MARK);
    expect(withTakeawayNote('sin cebolla', true)).toBe('PARA LLEVAR · sin cebolla');
    expect(withTakeawayNote('PARA LLEVAR · sin cebolla', false)).toBe('sin cebolla');
    expect(withTakeawayNote('x'.repeat(140), true).length).toBe(140);
    expect(isTakeawayNote('PARA LLEVAR')).toBeTrue();
    expect(isTakeawayNote('para llevar mañana')).toBeFalse();
    expect(noteWithoutTakeaway('PARA LLEVAR')).toBe('');
  });

  it('una línea pasa a para llevar y se une con otra igual que ya lo era', () => {
    let list = addPending([], burger);
    list = addPending(list, { ...burger, note: TAKEAWAY_MARK });
    list = togglePendingTakeaway(list, list[0].key);
    expect(list.length).toBe(1);
    expect(list[0].quantity).toBe(2);
    expect(toItemInputs(list)).toEqual([{ productId: 'h', unitId: 'u', quantity: 2, note: 'PARA LLEVAR' }]);
    list = togglePendingTakeaway(list, list[0].key);
    expect(list[0].note).toBe('');
  });
});
