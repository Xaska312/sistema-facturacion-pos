import { FormBuilder } from '@angular/forms';
import { applyFirstBarcode, productForm, skuFromName, toInput } from './product-form';

describe('skuFromName', () => {
  it('arma un código interno con el nombre, sin tildes', () => {
    expect(skuFromName('Gaseosa cola 400 ml')).toBe('GASE-COLA-400-ML');
    expect(skuFromName('Café molido  "Águila" x 500g')).toBe('CAFE-MOLI-AGUI-X');
    expect(skuFromName('  ')).toBe('');
  });
});

describe('applyFirstBarcode (decisión 388)', () => {
  it('creates, changes and removes the first barcode from the single field at the top', () => {
    const fb = new FormBuilder();
    const form = productForm(fb);
    applyFirstBarcode(fb, form, '   ');
    expect(form.controls.barcodes.length).toBe(0);
    applyFirstBarcode(fb, form, ' 7701234567890 ');
    expect(toInput(form).barcodes).toEqual([{ barcode: '7701234567890', unitId: null, internal: false }]);
    applyFirstBarcode(fb, form, '7709999999999');
    expect(form.controls.barcodes.length).toBe(1);
    expect(form.controls.barcodes.at(0).controls.barcode.value).toBe('7709999999999');
    expect(form.dirty).toBeTrue();
    applyFirstBarcode(fb, form, '');
    expect(form.controls.barcodes.length).toBe(0);
  });

  it('marks a code with spaces or symbols as invalid', () => {
    const fb = new FormBuilder();
    const form = productForm(fb);
    applyFirstBarcode(fb, form, '77 01');
    expect(form.controls.barcodes.at(0).invalid).toBeTrue();
  });
});
