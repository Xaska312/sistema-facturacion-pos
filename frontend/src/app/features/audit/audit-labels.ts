import { AuditData } from '../../core/api/audit.api';
import { BUSINESS_MODULES, BUSINESS_TYPES } from '../../shared/business-types';

/**
 * Nombres en español de la auditoría. El backend tiene la misma lista para el CSV
 * ({@code audit/application/AuditLabels.java}): si se agrega una acción, actualizar ambos.
 */
const ENTITIES: Readonly<Record<string, string>> = {
  audit: 'Auditoría',
  branch: 'Sucursal',
  business: 'Negocio',
  business_settings: 'Ajustes del negocio',
  cash_movement: 'Movimiento de caja',
  expense: 'Gasto',
  expense_category: 'Categoría de gasto',
  recurring_expense: 'Gasto fijo',
  withholding: 'Retención',
  cash_register: 'Caja',
  cash_session: 'Turno de caja',
  category: 'Categoría',
  credit_entry: 'Fiado',
  customer: 'Cliente',
  inventory_document: 'Documento de inventario',
  invitation: 'Invitación',
  member: 'Equipo',
  order: 'Pedido',
  price_list: 'Lista de precios',
  product: 'Producto',
  quote: 'Cotización',
  purchase_receipt: 'Compra',
  purchase_document: 'Factura del proveedor',
  supplier_payment: 'Pago a proveedor',
  purchase_return: 'Devolución al proveedor',
  product_model: 'Modelo con tallas',
  report: 'Reporte',
  role: 'Rol',
  sale: 'Venta',
  session: 'Sesión',
  dining_table: 'Mesa',
  dining_zone: 'Zona de mesas',
  dining_menu: 'Carta',
  kitchen_station: 'Estación de cocina',
  kitchen_ticket: 'Comanda',
  tip_payout: 'Reparto de propinas',
  modifier_group: 'Adiciones',
  tab: 'Cuenta de mesa',
  size_scale: 'Escala de tallas',
  supplier: 'Proveedor',
  tax: 'Impuesto',
  unit: 'Unidad de medida',
};

/** Sustantivo en minúscula para "Creó producto", "Desactivó caja"… */
const NOUNS: Readonly<Record<string, string>> = {
  branch: 'sucursal',
  cash_register: 'caja',
  category: 'categoría',
  customer: 'cliente',
  member: 'miembro del equipo',
  price_list: 'lista de precios',
  product: 'producto',
  product_model: 'modelo con tallas',
  role: 'rol',
  dining_table: 'mesa',
  dining_zone: 'zona de mesas',
  dining_menu: 'carta',
  kitchen_station: 'estación de cocina',
  modifier_group: 'grupo de adiciones',
  size_scale: 'escala de tallas',
  supplier: 'proveedor',
  tax: 'impuesto',
  unit: 'unidad de medida',
};

const ACTIONS: Readonly<Record<string, string>> = {
  AUDIT_EXPORTED: 'Exportó la auditoría',
  BRANDING_UPDATED: 'Cambió la marca del negocio (color o logo)',
  BUSINESS_CLOSED: 'Eliminó (cerró) el negocio',
  BUSINESS_CREATED: 'Creó el negocio',
  KITCHEN_SENT: 'Envió un pedido a cocina',
  PAYMENT_METHOD_CREATED: 'Agregó un medio de pago',
  PAYMENT_METHOD_UPDATED: 'Cambió un medio de pago (lo activó, lo apagó o lo renombró)',
  PRODUCT_MEDICINE_SAVED: 'Guardó la ficha de un medicamento',
  PURCHASE_RECEIVED: 'Recibió mercancía de un proveedor',
  PURCHASE_INVOICE_IMPORTED: 'Cargó la factura de un proveedor',
  PURCHASE_INVOICE_SCANNED: 'Leyó con IA la factura de un proveedor',
  SUPPLIER_PAYMENT_CREATED: 'Registró un pago a un proveedor',
  PURCHASE_RETURNED: 'Devolvió mercancía a un proveedor',
  EXPENSE_CREATED: 'Registró un gasto',
  EXPENSE_CLASSIFIED: 'Clasificó un egreso de caja como gasto',
  EXPENSE_UPDATED: 'Corrigió un gasto',
  EXPENSE_VOIDED: 'Anuló un gasto',
  EXPENSE_DOCUMENT_ATTACHED: 'Subió el soporte de un gasto',
  EXPENSE_CATEGORY_CREATED: 'Creó una categoría de gasto',
  EXPENSE_CATEGORY_UPDATED: 'Cambió una categoría de gasto',
  RECURRING_EXPENSE_CREATED: 'Creó un gasto fijo',
  CUSTOMER_WITHHOLDINGS_UPDATED: 'Cambió las retenciones habituales de un cliente',
  WITHHOLDING_CERTIFICATE_RECEIVED: 'Marcó recibido el certificado de retenciones',
  WITHHOLDING_CERTIFICATE_CLEARED: 'Desmarcó el certificado de retenciones',
  RECURRING_EXPENSE_UPDATED: 'Cambió un gasto fijo',
  RECURRING_EXPENSE_PAID: 'Pagó un gasto fijo',
  RECURRING_EXPENSE_SKIPPED: 'Marcó que un gasto fijo no se paga en una fecha',
  RECURRING_EXPENSE_UNSKIPPED: 'Deshizo el "no se paga" de un gasto fijo',
  TECHNICAL_DIRECTOR_UPDATED: 'Cambió los datos del director técnico',
  TAB_BILL_REQUESTED: 'Marcó que una mesa pidió la cuenta',
  TAB_BILL_REQUEST_CLEARED: 'Desmarcó que una mesa pidió la cuenta',
  DINING_LAYOUT_UPDATED: 'Cambió el plano de mesas de una zona',
  QUALITY_POINT_CREATED: 'Creó un punto de control de temperatura',
  QUALITY_POINT_UPDATED: 'Cambió un punto de control de temperatura',
  QUALITY_READING_RECORDED: 'Registró una lectura de temperatura y humedad',
  ADVERSE_EVENT_RECORDED: 'Registró un evento adverso',
  ADVERSE_EVENT_REPORTED: 'Anotó el reporte al INVIMA de un evento adverso',
  CASH_DRAWER_OPENED: 'Abrió el cajón monedero sin una venta',
  DINING_ZONE_CASH_REGISTER_UPDATED: 'Cambió la caja de una zona de mesas',
  DINING_MENU_CREATED: 'Creó una carta',
  DINING_MENU_UPDATED: 'Editó una carta',
  TIP_PAYOUT_CREATED: 'Registró un reparto de propinas',
  CONSUMPTION_TAX_APPLIED: 'Aplicó el impuesto al consumo a categorías',
  KITCHEN_TICKET_REPRINTED: 'Reimprimió una comanda',
  KITCHEN_TICKET_STATUS: 'Cambió el estado de una comanda',
  TAB_CANCELLED: 'Canceló una cuenta de mesa',
  TAB_CHARGED: 'Cobró una cuenta de mesa',
  TAB_ITEMS_ADDED: 'Agregó productos a una cuenta',
  TAB_ITEM_VOIDED: 'Quitó un producto de una cuenta',
  TAB_MERGED: 'Unió dos cuentas',
  TAB_MOVED: 'Movió una cuenta de mesa',
  DINING_TABLE_REMOVED: 'Quitó una mesa',
  TAB_OPENED: 'Abrió una cuenta',
  TAB_UPDATED: 'Cambió los datos de una cuenta',
  BUSINESS_PROFILE_CHANGED: 'Cambió el tipo de negocio o sus módulos',
  BUSINESS_RENAMED: 'Cambió el nombre comercial o la razón social',
  BUSINESS_REACTIVATED: 'Reactivó el negocio',
  BUSINESS_SUSPENDED: 'Suspendió el negocio',
  CASH_MOVEMENT_CREATED: 'Registró un movimiento de caja',
  CREDIT_LIMIT_EXCEEDED: 'Fió por encima del cupo',
  CREDIT_PAYMENT_RECEIVED: 'Recibió un abono de fiado',
  CREDIT_PAYMENT_VOIDED: 'Anuló un abono de fiado',
  CASH_SESSION_CLOSED: 'Cerró caja',
  CASH_SESSION_JOINED: 'Se unió a una caja compartida',
  ORDER_CANCELLED: 'Canceló un pedido',
  ORDER_CREATED: 'Creó un pedido',
  ORDER_DELIVERED: 'Entregó un pedido',
  ORDER_DELIVERY_VOIDED: 'Anuló la entrega de un pedido',
  ORDER_DEPOSIT_REFUNDED: 'Devolvió el anticipo de un pedido cancelado',
  ORDER_PAYMENT_RECEIVED: 'Recibió un anticipo de pedido',
  ORDER_UPDATED: 'Modificó un pedido',
  QUOTE_CONVERTED: 'Convirtió una cotización',
  QUOTE_CREATED: 'Creó una cotización',
  QUOTE_REJECTED: 'Rechazó una cotización',
  QUOTE_UPDATED: 'Modificó una cotización',
  CASH_SESSION_LEFT: 'Dejó una caja compartida',
  CASH_SESSION_OPENED: 'Abrió caja',
  INVENTORY_DOCUMENT_CREATED: 'Registró un documento de inventario',
  INVITATION_ACCEPTED: 'Aceptó una invitación',
  INVITATION_CREATED: 'Invitó a una persona',
  INVITATION_RESENT: 'Reenvió una invitación',
  INVITATION_REVOKED: 'Anuló una invitación',
  PRODUCT_MODEL_VARIANTS_ADDED: 'Agregó tallas o colores a un modelo',
  PRODUCT_VARIANT_UPDATED: 'Cambió el código o el estado de una talla',
  PRODUCTS_IMPORTED: 'Importó productos',
  REPORT_EXPORTED: 'Exportó un reporte',
  SALE_CREATED: 'Registró una venta',
  SALE_VOIDED: 'Anuló una venta',
  SCALE_PLU_ASSIGNED: 'Asignó un PLU de la báscula',
  SCALE_PLU_REMOVED: 'Quitó un PLU de la báscula',
  SCALE_SETTINGS_UPDATED: 'Cambió el formato de la báscula',
  SESSION_ENDED: 'Cerró sesión',
  SESSION_STARTED: 'Entró al negocio',
  SETTINGS_UPDATED: 'Cambió los ajustes del negocio',
  STOCK_LEVELS_UPDATED: 'Cambió existencias mínimas y máximas',
  TENANT_PROVISIONED: 'Quedó como dueño del negocio',
};

const VERBS: Readonly<Record<string, string>> = {
  CREATED: 'Creó',
  UPDATED: 'Modificó',
  ACTIVATED: 'Activó',
  DEACTIVATED: 'Desactivó',
  DELETED: 'Eliminó',
};

/** Nombre de los datos guardados en el detalle; lo que no está aquí se muestra con su nombre técnico. */
const FIELDS: Readonly<Record<string, string>> = {
  active: 'Activo',
  customerName: 'Cliente',
  guests: 'Personas',
  into: 'Hacia',
  item: 'Producto',
  kind: 'Tipo',
  label: 'Cuenta',
  notes: 'Notas',
  position: 'Orden',
  seats: 'Puestos',
  sentToKitchen: 'Ya había salido a cocina',
  station: 'Estación',
  tickets: 'Comandas',
  copy: 'Copia',
  main: 'Principal',
  zone: 'Zona',
  address: 'Dirección',
  allowNegativeStock: 'Vender sin existencias',
  amount: 'Monto',
  barcode: 'Código de barras',
  branches: 'Sucursales',
  businessType: 'Tipo de negocio',
  by: 'Quién',
  bytes: 'Tamaño (bytes)',
  cashRegisterId: 'Caja (id)',
  cashSessionId: 'Turno de caja (id)',
  categoryId: 'Categoría (id)',
  cityCode: 'Ciudad (código DANE)',
  code: 'Código',
  color: 'Color',
  colors: 'Colores',
  cost: 'Costo',
  counted: 'Contado',
  created: 'Variantes creadas',
  customerId: 'Cliente (id)',
  description: 'Descripción',
  difference: 'Diferencia',
  document: 'Documento',
  email: 'Correo',
  expected: 'Esperado',
  file: 'Archivo',
  from: 'Desde',
  items: 'Líneas',
  legalName: 'Razón social',
  logo: 'Logo',
  maxStock: 'Existencia máxima',
  minStock: 'Existencia mínima',
  name: 'Nombre',
  number: 'Número',
  orderId: 'Pedido (id)',
  orderNumber: 'Pedido',
  openingAmount: 'Base de efectivo',
  permissions: 'Permisos',
  phone: 'Teléfono',
  price: 'Precio',
  prospectName: 'Prospecto',
  quoteTerms: 'Condiciones de cotización',
  quoteValidityDays: 'Vigencia de cotización (días)',
  rate: 'Tarifa',
  reason: 'Motivo',
  roles: 'Roles',
  rows: 'Filas',
  saleId: 'Venta (id)',
  salePrice: 'Precio de venta',
  sizes: 'Tallas',
  sku: 'SKU',
  skuPrefix: 'Prefijo del SKU',
  slug: 'Identificador',
  status: 'Estado',
  tax: 'Impuesto',
  timezone: 'Zona horaria',
  to: 'Hasta',
  total: 'Total',
  totalBefore: 'Total anterior',
  options: 'Opciones',
  products: 'Productos',
  tradeName: 'Nombre comercial',
  categories: 'Categorías',
  maxSelect: 'Máximo a elegir',
  minSelect: 'Mínimo a elegir',
  modules: 'Módulos',
  type: 'Tipo',
  validUntil: 'Válida hasta',
  variants: 'Variantes',
  branch: 'Sede',
  cashMovementId: 'Movimiento de caja (id)',
  category: 'Categoría',
  date: 'Fecha',
  fromCash: 'Salió de la caja',
  method: 'Medio de pago',
  note: 'Nota',
  originalName: 'Nombre original',
  reference: 'Referencia',
  supplier: 'Proveedor',
  dayOfMonth: 'Día del mes',
  dueDate: 'Fecha de pago',
  expenseNumber: 'Número del gasto',
  frequency: 'Frecuencia',
  startsOn: 'Desde',
  received: 'Recibido',
  withheld: 'Retenido',
  withholdingReversed: 'Retención reversada',
  count: 'Cantidad',
};

export function entityLabel(entity: string): string {
  return ENTITIES[entity] ?? entity;
}

export function actionLabel(action: string, entity: string | null = null): string {
  const known = ACTIONS[action];
  if (known) {
    return known;
  }
  const cut = action.lastIndexOf('_');
  const verb = cut < 0 ? undefined : VERBS[action.slice(cut + 1)];
  if (!verb) {
    return action;
  }
  const noun = entity ? NOUNS[entity] : undefined;
  return noun ? `${verb} ${noun}` : verb;
}

export function fieldLabel(field: string): string {
  return FIELDS[field] ?? field;
}

/** Valor legible de un dato guardado: vacío → "—", sí/no, listas y objetos en una línea. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No';
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? '—' : value.map((v) => displayValue(v)).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

/** Tipo de negocio y módulos (Fase 12a) con sus nombres; lo demás, como {@link displayValue}. */
export function fieldValue(field: string, value: unknown): string {
  if (field === 'businessType' && typeof value === 'string') {
    return BUSINESS_TYPES.find((t) => t.code === value)?.label ?? value;
  }
  if (field === 'kind' && typeof value === 'string') {
    return ({ TABLE: 'Mesa', TAKEAWAY: 'Para llevar', DELIVERY: 'Domicilio', NAMED: 'Cuenta sin mesa' } as Record<string, string>)[value] ?? value;
  }
  if (field === 'modules' && typeof value === 'string') {
    const codes = value.split(',').filter((c) => c !== '');
    return codes.length === 0 ? 'Ninguno'
      : codes.map((c) => BUSINESS_MODULES.find((m) => m.code === c)?.label ?? c).join(', ');
  }
  return displayValue(value);
}

export interface DataRow {
  field: string;
  label: string;
  before: string;
  after: string;
  /** Hay datos de antes y después, y este cambió. */
  changed: boolean;
}

/**
 * Filas del detalle: cada dato con su valor antes y después, en el orden en que se guardaron (primero los de
 * "después"). Solo se marca "cambió" cuando hay ambas versiones; en una creación todo es nuevo.
 */
export function dataRows(before: AuditData | null, after: AuditData | null): DataRow[] {
  const keys = [...Object.keys(after ?? {}), ...Object.keys(before ?? {})].filter((k, i, all) => all.indexOf(k) === i);
  const compare = before !== null && after !== null;
  return keys.map((field) => {
    const old = fieldValue(field, before?.[field]);
    const now = fieldValue(field, after?.[field]);
    return { field, label: fieldLabel(field), before: old, after: now, changed: compare && old !== now };
  });
}

/** Opciones de módulo para el filtro, ordenadas por nombre en español. */
export function entityOptions(actions: readonly { entity: string }[]): { value: string; label: string }[] {
  return [...new Set(actions.map((a) => a.entity))]
    .map((value) => ({ value, label: entityLabel(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

/** Opciones de acción para el filtro (de un módulo, o de todos si no hay módulo). */
export function actionOptions(actions: readonly { entity: string; action: string }[], entity: string | null):
  { value: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const a of actions) {
    if (!entity || a.entity === entity) {
      seen.set(a.action, actionLabel(a.action, a.entity));
    }
  }
  return [...seen.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}
