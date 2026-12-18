import { BusinessType } from '../core/api/api.models';
import { XIconName } from './icons/xicons';

/**
 * Tipos de negocio y módulos (Fase 12a, decisión 267). Espejo de BusinessType y BusinessModule del backend: el tipo
 * propone los módulos y el dueño los prende o apaga en Ajustes. Restaurante es abierto desde la decisión 273 y Droguería
 * desde la 287 (con aviso de lo que aún no tiene).
 */
export type BusinessModule = 'CREDIT' | 'ORDERS' | 'QUOTES' | 'VARIANTS' | 'SCALE' | 'MODIFIERS' | 'TABLES' | 'KITCHEN'
  | 'MEDICINES' | 'ROUTES';

export interface BusinessTypeInfo {
  code: BusinessType;
  label: string;
  description: string;
  glyph: XIconName;
  /** Se puede elegir al crear el negocio o en Ajustes. */
  open: boolean;
  /** Aviso al elegirlo (Farmacia: lo que aún no tiene; decisión 287). */
  notice?: string;
  defaultModules: readonly BusinessModule[];
}

export interface BusinessModuleInfo {
  code: BusinessModule;
  label: string;
  description: string;
  glyph: XIconName;
  /** Módulo que necesita encendido (Cocina se alimenta de las cuentas de Mesas; Rutas reparte Pedidos). */
  requires?: BusinessModule;
}

export const BUSINESS_TYPES: readonly BusinessTypeInfo[] = [
  { code: 'RETAIL', label: 'Comercio', description: 'Tienda, papelería, ropa, ferretería, almacén…', glyph: 'type-retail',
    open: true, defaultModules: ['CREDIT', 'ORDERS', 'QUOTES', 'VARIANTS', 'SCALE'] },
  { code: 'SERVICES', label: 'Servicios', description: 'Taller, impresiones, instalaciones, mantenimiento…',
    glyph: 'type-services', open: true, defaultModules: ['CREDIT', 'ORDERS', 'QUOTES'] },
  { code: 'RESTAURANT', label: 'Restaurante', description: 'Mesas, comandas, cocina y propinas.', glyph: 'type-restaurant',
    open: true, defaultModules: ['ORDERS', 'MODIFIERS', 'TABLES', 'KITCHEN'] },
  { code: 'PHARMACY', label: 'Droguería', description: 'Medicamentos con fórmula, compras, lotes, vencimientos y temperatura.',
    glyph: 'type-pharmacy', open: true, defaultModules: ['CREDIT', 'ORDERS', 'QUOTES', 'MEDICINES'],
    notice: 'La factura electrónica de la DIAN y el control especial (libro oficial y Anexo 13) llegan después. '
      + 'Mientras tanto, el tiquete es un comprobante interno.' },
  { code: 'DISTRIBUTOR', label: 'Distribuidora', description: 'Venta al detal y por mayor, pedidos y rutas de entrega.',
    glyph: 'type-distributor', open: true, defaultModules: ['CREDIT', 'ORDERS', 'QUOTES', 'ROUTES'] },
];

export const BUSINESS_MODULES: readonly BusinessModuleInfo[] = [
  { code: 'CREDIT', label: 'Fiados', description: 'Vender a crédito con cupo por cliente y recibir abonos.', glyph: 'credit' },
  { code: 'ORDERS', label: 'Pedidos', description: 'Encargos con anticipo y fecha de entrega.', glyph: 'orders' },
  { code: 'QUOTES', label: 'Cotizaciones', description: 'Cotizaciones en PDF que se convierten en venta o pedido.', glyph: 'quotes' },
  { code: 'VARIANTS', label: 'Tallas y colores', description: 'Productos con tallas y colores (calzado, ropa).', glyph: 'variants' },
  { code: 'SCALE', label: 'Báscula', description: 'Etiquetas de báscula y venta por peso con código.', glyph: 'scale' },
  { code: 'MODIFIERS', label: 'Adiciones', description: 'Tamaños, extras con precio y notas por producto ("sin cebolla").',
    glyph: 'modifiers' },
  { code: 'TABLES', label: 'Mesas', description: 'Mesas por zona y cuentas abiertas: mesa, para llevar y domicilio.',
    glyph: 'tables' },
  { code: 'KITCHEN', label: 'Cocina y comandas', description: 'Enviar lo pedido a cocina y bar, pantalla de cocina e imprimir comandas.',
    glyph: 'kitchen', requires: 'TABLES' },
  { code: 'MEDICINES', label: 'Medicamentos', description: 'Ficha del medicamento (registro INVIMA, CUM, principio activo, venta con fórmula) y catálogo del INVIMA.',
    glyph: 'type-pharmacy' },
  { code: 'ROUTES', label: 'Rutas de entrega', description: 'Pedidos que salen con un repartidor, hoja de ruta y cierre cuando vuelve.',
    glyph: 'routes', requires: 'ORDERS' },
];

export function businessTypeInfo(code: BusinessType | null | undefined): BusinessTypeInfo {
  return BUSINESS_TYPES.find((t) => t.code === code) ?? BUSINESS_TYPES[0];
}

/** Autoridad del token cuando el módulo está encendido (p. ej. "module:credit"). */
export function moduleAuthority(module: BusinessModule): string {
  return `module:${module.toLowerCase()}`;
}

/** Permisos de roles que solo valen con su módulo encendido (espejo de BusinessModule.permissions del backend). */
const MODULE_BY_PERMISSION_PREFIX: Readonly<Record<string, BusinessModule>> = {
  credit: 'CREDIT',
  orders: 'ORDERS',
  quotes: 'QUOTES',
  modifiers: 'MODIFIERS',
  tables: 'TABLES',
  kitchen: 'KITCHEN',
  pharmacy: 'MEDICINES',
};

/** Módulo del que depende un permiso de rol, o null si es de la base. */
export function permissionModule(permission: string): BusinessModule | null {
  return MODULE_BY_PERMISSION_PREFIX[permission.split(':')[0]] ?? null;
}

/**
 * Permisos de roles que solo valen si el plan incluye la función (espejo de PlanFeature.permissions del backend,
 * decisión 288). Sin la función el permiso no está en la sesión de nadie, como pasa con un módulo apagado.
 */
const PLAN_AUTHORITY_BY_PERMISSION: Readonly<Record<string, string>> = {
  'purchases:read': 'plan:purchases',
  'purchases:receive': 'plan:purchases',
  'purchases:pay': 'plan:purchases',
  'purchases:import': 'plan:purchases',
  'cash:drawer': 'plan:direct-print',
  'audit:read': 'plan:audit',
  'inventory:transfer': 'plan:transfers',
  'purchases:scan': 'plan:ai',
  'ai:ask': 'plan:ai',
};

/**
 * Autoridad que habilita un permiso de rol ("module:tables" o "plan:ai"), o null si es de la base. Si esa autoridad
 * no está en la sesión, el permiso no cuenta para nadie en este negocio.
 */
export function permissionGate(permission: string): string | null {
  const module = permissionModule(permission);
  return module !== null ? moduleAuthority(module) : PLAN_AUTHORITY_BY_PERMISSION[permission] ?? null;
}

/** Módulos en el orden de la lista (para comparar y mostrar). */
export function sortModules(modules: Iterable<BusinessModule>): BusinessModule[] {
  const set = new Set(modules);
  return BUSINESS_MODULES.map((m) => m.code).filter((code) => set.has(code));
}

/** Quita los módulos a los que les falta el que necesitan (al apagar Mesas se apaga Cocina). */
export function withRequirements(modules: Iterable<BusinessModule>): BusinessModule[] {
  const set = new Set(modules);
  return sortModules([...set].filter((code) => {
    const needs = BUSINESS_MODULES.find((m) => m.code === code)?.requires;
    return !needs || set.has(needs);
  }));
}
