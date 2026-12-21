/** Qué partes de Ajustes ve esta persona en este negocio (según módulos, plan y permisos). */
export interface SettingsFlags {
  subscription: boolean;
  quotes: boolean;
  credit: boolean;
  tables: boolean;
  medicines: boolean;
  canEdit: boolean;
  digest: boolean;
  directPrint: boolean;
  owner: boolean;
}

export interface SettingsIndexEntry {
  /** id del elemento en la página al que se salta. */
  id: string;
  label: string;
}

/**
 * Índice de Ajustes (decisión 389): la página es larga y la persona no sabía qué había más abajo. Arriba van enlaces
 * a cada parte, en el mismo orden de la página y solo con las partes que se muestran.
 */
export function settingsIndex(f: SettingsFlags): SettingsIndexEntry[] {
  const all: [boolean, string, string][] = [
    [true, 'nombre', 'Nombre y razón social'],
    [true, 'tipo', 'Tipo y módulos'],
    [f.subscription, 'suscripcion', 'Suscripción'],
    [true, 'ventas', 'Ventas e impuestos'],
    [true, 'horario', 'Horario'],
    [true, 'documentos', 'Tiquete y documentos'],
    [f.quotes, 'cotizaciones', 'Cotizaciones'],
    [f.credit, 'fiados', 'Fiados'],
    [f.tables, 'mesas', 'Mesas'],
    [f.medicines, 'vencimientos', 'Vencimientos'],
    [f.tables && f.canEdit, 'inc', 'Impuesto al consumo'],
    [f.medicines, 'director', 'Director técnico'],
    [true, 'marca', 'Marca'],
    [true, 'medios-pago', 'Medios de pago'],
    [f.digest, 'resumen-aska', 'Resumen de Aska'],
    [f.directPrint, 'impresora', 'Impresora'],
    [f.owner, 'eliminar', 'Eliminar el negocio'],
  ];
  return all.filter(([shown]) => shown).map(([, id, label]) => ({ id, label }));
}
