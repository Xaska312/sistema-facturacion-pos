/**
 * Íconos propios de XASKA (identidad, opción D "duotono desplazado"): una línea redondeada de 1,8 sobre una forma
 * del color de marca, corrida un poco hacia abajo y a la derecha. Cada ícono tiene su trazo y su forma de relleno
 * (en una cuadrícula de 24 × 24). Solo SVG en línea: sin fuentes de íconos ni archivos aparte.
 */
export interface XIconDef {
  /** Trazo (paths, círculos, rectángulos) en color de texto. */
  stroke: string;
  /** Forma de relleno, en el color de marca, que se desplaza detrás del trazo. */
  fill: string;
}

export const XICONS = {
  home: { stroke: '<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
    fill: '<path d="M5 10l7-5.5 7 5.5v10H5z"/>' },
  sell: { stroke: '<path d="M3 4h2l2.2 10.5a1 1 0 0 0 1 .8h9.3a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    fill: '<path d="M6.2 8H20l-1.4 6.6a1 1 0 0 1-1 .7H8.2z"/>' },
  cash: { stroke: '<rect x="3" y="9" width="18" height="10" rx="1.5"/><path d="M7 9V5h10v4"/><path d="M3 15h18"/>',
    fill: '<rect x="3" y="9" width="18" height="10" rx="1.5"/>' },
  sales: { stroke: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    fill: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/>' },
  credit: { stroke: '<path d="M5 6a2 2 0 0 1 2-2h11v13H7a2 2 0 0 0-2 2z"/><path d="M5 19a2 2 0 0 0 2 2h11v-4"/><path d="M9 8h5"/>',
    fill: '<path d="M5 6a2 2 0 0 1 2-2h11v13H7a2 2 0 0 0-2 2z"/>' },
  orders: { stroke: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    fill: '<rect x="3" y="10" width="18" height="11" rx="2"/>' },
  quotes: { stroke: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
    fill: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/>' },
  'cash-history': { stroke: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/>',
    fill: '<circle cx="12" cy="12" r="8.5"/>' },
  reports: { stroke: '<path d="M4 20h16M7 16v-4M12 16V8M17 16v-6"/>',
    fill: '<path d="M10.5 8h3v8h-3zM5.5 12h3v4h-3zM15.5 10h3v6h-3z"/>' },
  audit: { stroke: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    fill: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/>' },
  products: { stroke: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
    fill: '<path d="M12 3l8 4.5L12 12 4 7.5z"/>' },
  catalog: { stroke: '<path d="M3 4h8l10 10-7 7L3 11z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    fill: '<path d="M3 4h8l10 10-7 7L3 11z"/>' },
  stock: { stroke: '<path d="M3 9 12 4l9 5v11H3z"/><path d="M7 20v-6h10v6M7 17h10"/>',
    fill: '<path d="M3 9 12 4l9 5v11H3z"/>' },
  movements: { stroke: '<path d="M4 8h15l-3-3M20 16H5l3 3"/>',
    fill: '<rect x="4" y="6" width="11" height="4" rx="2"/><rect x="9" y="14" width="11" height="4" rx="2"/>' },
  customers: { stroke: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M16.5 13.5a5 5 0 0 1 4.5 5.5"/>',
    fill: '<circle cx="9" cy="8" r="3"/>' },
  suppliers: { stroke: '<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    fill: '<path d="M3 6h11v10H3z"/>' },
  purchases: { stroke: '<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/><path d="M9 3.5l8 4"/>',
    fill: '<path d="M4 8l8 4v9l-8-4z"/>' },
  dispensing: { stroke: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M11 6.5v5M8.5 9h5"/>',
    fill: '<path d="M5 4h11a3 3 0 0 1 3 3v7H8a3 3 0 0 0-3 3z"/>' },
  quality: { stroke: '<path d="M10 4.5a2 2 0 0 1 4 0v8.8a4.5 4.5 0 1 1-4 0z"/><path d="M12 9.5v7"/><path d="M17.5 6h3M17.5 9.5h3M17.5 13h2"/>',
    fill: '<circle cx="12" cy="17" r="3"/>' },
  expiry: { stroke: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9.5 13.5l5 5M14.5 13.5l-5 5"/>',
    fill: '<rect x="3" y="10" width="18" height="11" rx="2"/>' },
  payables: { stroke: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><circle cx="12" cy="11" r="3.5"/><path d="M12 9.5V11l1 1"/>',
    fill: '<circle cx="12" cy="11" r="3.5"/>' },
  expenses: { stroke: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.5h18"/><path d="M12 12.5v4.5M9.8 15l2.2 2.2 2.2-2.2"/>',
    fill: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2.5H3z"/>' },
  withholdings: { stroke: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 15l6-6"/><circle cx="9.5" cy="9.5" r="1.2"/><circle cx="14.5" cy="14.5" r="1.2"/>',
    fill: '<path d="M6 3h12v6H6z"/>' },
  income: { stroke: '<path d="M4 20h16"/><path d="M6 16l4-5 3 3 5-7"/><path d="M15 7h3v3"/>',
    fill: '<path d="M6 16l4-5 3 3 5-7v13H6z"/>' },
  finance: { stroke: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 15v-3M11 15V9M15 15v-5M19 15v-2"/><path d="M3 18h18"/>',
    fill: '<rect x="3" y="4" width="18" height="6" rx="2"/>' },
  branches: { stroke: '<path d="M4 21V5l8-2v18M12 8h8v13M2 21h20M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2"/>',
    fill: '<path d="M4 21V5l8-2v18z"/>' },
  registers: { stroke: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8.5 12h.5M12 12h.5M15.5 12h.5M8.5 16h.5M12 16h.5M15.5 16h.5"/>',
    fill: '<rect x="5" y="3" width="14" height="7" rx="2"/>' },
  users: { stroke: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    fill: '<circle cx="12" cy="8" r="4"/>' },
  roles: { stroke: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    fill: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>' },
  settings: { stroke: '<path d="M4 7h8.5M17.5 7H20M4 17h3M11 17h9"/><circle cx="9" cy="17" r="2"/><circle cx="15" cy="7" r="2"/>',
    fill: '<circle cx="9" cy="17" r="2"/><circle cx="15" cy="7" r="2"/>' },
  all: { stroke: '<rect x="4" y="4" width="6" height="6" rx="2"/><rect x="14" y="4" width="6" height="6" rx="2"/><rect x="4" y="14" width="6" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>',
    fill: '<rect x="4" y="4" width="6" height="6" rx="2"/>' },
  platform: { stroke: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.5M7 17h.5"/>',
    fill: '<rect x="3" y="4" width="18" height="6" rx="2"/>' },
  // Consola de plataforma (identidad parte 4).
  tenants: { stroke: '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M10 20v-5h4v5"/>',
    fill: '<path d="M4 12h16v8H4z"/>' },
  subscriptions: { stroke: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M15 15.5a3 3 0 1 1-1-2.2M15 12.5v1.5h-1.5"/>',
    fill: '<rect x="3" y="5" width="18" height="5" rx="2"/>' },
  codes: { stroke: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
    fill: '<path d="M3 8a2 2 0 0 0 2-2h9v12H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/>' },
  plans: { stroke: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
    fill: '<path d="M12 3 3 8l9 5 9-5z"/>' },
  security: { stroke: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><rect x="9" y="11" width="6" height="5" rx="1"/><path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11"/>',
    fill: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>' },
  // Agente de WhatsApp (decisión 362).
  chat: { stroke: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    fill: '<path d="M4 5h16v11H9l-5 4z"/>' },
  // Tipos de negocio y módulos (Fase 12a).
  'type-retail': { stroke: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M9 12a3 3 0 0 0 6 0"/>',
    fill: '<path d="M5 8h14l-1 12H6z"/>' },
  'type-services': { stroke: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16v4h4l5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
    fill: '<circle cx="15" cy="9" r="4"/>' },
  'type-restaurant': { stroke: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 3v18"/><path d="M17 21V3c-2 0-3.5 2.5-3.5 6v3H17"/>',
    fill: '<path d="M13.5 9c0-3.5 1.5-6 3.5-6v9h-3.5z"/><rect x="6" y="3" width="4" height="9" rx="2"/>' },
  'type-pharmacy': { stroke: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7.5v9M7.5 12h9"/>',
    fill: '<rect x="3" y="3" width="18" height="18" rx="4"/>' },
  // Distribuidora y rutas de entrega (decisión 401).
  'type-distributor': { stroke: '<path d="M2 6h11v10H2z"/><path d="M13 9h4l3.5 3.5V16H13"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    fill: '<path d="M2 6h11v10H2z"/>' },
  routes: { stroke: '<path d="M12 21s-5-5.2-5-9a5 5 0 0 1 10 0c0 3.8-5 9-5 9z"/><circle cx="12" cy="12" r="1.8"/><path d="M4 21h4M16 21h4"/>',
    fill: '<path d="M12 21s-5-5.2-5-9a5 5 0 0 1 10 0c0 3.8-5 9-5 9z"/>' },
  variants: { stroke: '<path d="M9 3 4 6l2 4 2-1v12h8V9l2 1 2-4-5-3a3 3 0 0 1-6 0z"/>',
    fill: '<path d="M8 9v12h8V9z"/>' },
  scale: { stroke: '<path d="M12 4v16M6 20h12M5 7h14"/><path d="M5 7 2.5 13a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z"/>',
    fill: '<path d="M2.5 13a2.5 2.5 0 0 0 5 0zM16.5 13a2.5 2.5 0 0 0 5 0z"/>' },
  // Adiciones (Fase 12b-1): un vaso con una ficha "+" al lado.
  modifiers: { stroke: '<path d="M5 6h10l-1.2 14H6.2z"/><path d="M5 10h10"/><path d="M18 4v6M15 7h6"/>',
    fill: '<path d="M5 10h10l-.85 10H5.85z"/>' },
  // Mesas y cuentas (Fase 12b-2).
  tables: { stroke: '<path d="M3 9h18"/><path d="M6 9v10M18 9v10"/><path d="M4 9l1.5-4h13L20 9"/><path d="M9 14h6"/>',
    fill: '<path d="M4 9l1.5-4h13L20 9z"/>' },
  takeaway: { stroke: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M10 13h4"/>',
    fill: '<path d="M6 8h12l-.5 6H6.5z"/>' },
  delivery: { stroke: '<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M9 17.5h6l-2-7H9"/><path d="M15 17.5l2.5-7h-3"/><path d="M3 10h6"/>',
    fill: '<rect x="3" y="7" width="7" height="5" rx="1"/>' },
  // Cocina y comandas (Fase 12b-3): gorro de cocinero, comanda impresa y mesero (campana de servir).
  kitchen: { stroke: '<path d="M7 14a4 4 0 0 1-.6-7.95A5 5 0 0 1 12 3a5 5 0 0 1 5.6 3.05A4 4 0 0 1 17 14"/><path d="M7 14v6h10v-6"/><path d="M7 17h10"/>',
    fill: '<path d="M7 14h10v6H7z"/>' },
  comanda: { stroke: '<path d="M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21z"/><path d="M9.5 7.5h5M9.5 11h5M9.5 14.5h3"/>',
    fill: '<path d="M7 11h10v10l-2.5-1.5L12 21l-2.5-1.5L7 21z"/>' },
  waiter: { stroke: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M2.5 16h19"/><path d="M12 8V6.5M10.5 6.5h3"/><path d="M5 19.5h14"/>',
    fill: '<path d="M4 16a8 8 0 0 1 16 0z"/>' },
  // Propinas (Fase 12b-5): un frasco con una moneda.
  tips: { stroke: '<path d="M7 7h10"/><path d="M8 7v1.5a3 3 0 0 1-1.5 2.6V19a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-7.9A3 3 0 0 1 16 8.5V7"/><path d="M8 3.5h8V7H8z"/><circle cx="12" cy="15" r="2.5"/>',
    fill: '<path d="M6.5 13h11v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z"/>' },
} as const satisfies Record<string, XIconDef>;

export type XIconName = keyof typeof XICONS;

/** SVG completo (sin dimensiones: las pone el componente). Los trazos usan currentColor. */
export function xiconMarkup(name: XIconName): string {
  const icon: XIconDef = XICONS[name];
  return '<g class="xicon-fill" transform="translate(1.6 1.6)">' + icon.fill + '</g>' + icon.stroke;
}
