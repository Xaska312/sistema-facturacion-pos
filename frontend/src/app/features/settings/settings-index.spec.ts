import { SettingsFlags, settingsIndex } from './settings-index';

const NONE: SettingsFlags = { subscription: false, quotes: false, credit: false, tables: false, medicines: false,
  canEdit: false, digest: false, directPrint: false, owner: false };

describe('settingsIndex (decisión 389)', () => {
  it('lists only the parts that are on the page, in page order', () => {
    expect(settingsIndex(NONE).map((e) => e.id))
      .toEqual(['nombre', 'tipo', 'ventas', 'horario', 'documentos', 'marca', 'medios-pago']);
  });

  it('adds module and plan parts when they show', () => {
    const ids = settingsIndex({ ...NONE, subscription: true, credit: true, tables: true, canEdit: true, owner: true })
      .map((e) => e.id);
    expect(ids).toEqual(['nombre', 'tipo', 'suscripcion', 'ventas', 'horario', 'documentos', 'fiados', 'mesas', 'inc', 'marca',
      'medios-pago', 'eliminar']);
  });

  it('hides the consumption tax for someone who cannot edit', () => {
    expect(settingsIndex({ ...NONE, tables: true }).map((e) => e.id)).not.toContain('inc');
  });
});
