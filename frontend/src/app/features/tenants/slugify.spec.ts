import { businessSlug, slugify } from './slugify';

describe('slugify', () => {
  it('quita tildes, espacios y símbolos', () => {
    expect(slugify('Tienda Doña Ana!')).toBe('tienda_dona_ana');
  });

  it('antepone letra si empieza por número', () => {
    expect(slugify('24 Horas')).toBe('n_24_horas');
  });

  it('cumple el patrón del backend', () => {
    expect(/^[a-z][a-z0-9_]{2,40}$/.test(slugify('Droguería La Esquina del Barrio Central de Bogotá'))).toBeTrue();
  });

  it('arma el identificador del negocio sin preguntarlo (decisión 385)', () => {
    const valid = /^[a-z][a-z0-9_]{2,40}$/;
    expect(businessSlug('Minimercado La Esquina')).toBe('minimercado_la_esquina');
    expect(businessSlug('Yo')).toBe('yo_negocio');
    expect(businessSlug('!!!')).toBe('negocio');
    expect(businessSlug('Tienda Doña Ana', '482')).toBe('tienda_dona_ana_482');
    expect(valid.test(businessSlug('Droguería La Esquina del Barrio Central de Bogotá', '123'))).toBeTrue();
    expect(businessSlug('Droguería La Esquina del Barrio Central de Bogotá', '123').length).toBeLessThanOrEqual(41);
  });
});
