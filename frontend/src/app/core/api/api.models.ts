import { WithholdingLine } from './withholdings.api';
import type { DispensationInput } from './pharmacy.api';

/** Modelos de la API (espejo de los DTO del backend). */

export type BusinessType = 'RETAIL' | 'PHARMACY' | 'RESTAURANT' | 'SERVICES' | 'DISTRIBUTOR';
export type TenantStatus = 'PROVISIONING' | 'ACTIVE' | 'SUSPENDED' | 'FAILED' | 'DELETED';

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  platformAdmin: boolean;
  /** Confirmó su correo con el enlace que le llegó (requisito para crear un negocio). */
  emailVerified: boolean;
}

export interface TenantSummary {
  id: string;
  slug: string;
  legalName: string;
  tradeName: string;
  businessType: BusinessType;
  status: TenantStatus;
  owner: boolean;
  /** Motivo de la suspensión (solo si está suspendido). */
  suspensionReason?: string | null;
  /** Suspendido porque su dueño lo cerró ("eliminó"). */
  closedByOwner?: boolean;
}

export interface SessionResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserSummary;
  tenantId: string | null;
  permissions: string[];
  tenants: TenantSummary[];
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string | null;
  /** Casilla "Acepto los Términos y la Política de datos" (obligatoria, decisión 250). */
  acceptTerms: boolean;
}

export interface CreateTenantRequest {
  slug: string;
  legalName: string;
  tradeName: string;
  businessType: BusinessType;
  activationCode?: string;
  /** Decisión 303: crearlo para pagar ya con Bre-B (si ya usó la prueba, nace vencido hasta que se apruebe el pago). */
  payNow?: boolean;
  /** Decisión 312: código de invitación de otro negocio o de un aliado. */
  referralCode?: string;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  cityCode: string | null;
  phone: string | null;
  active: boolean;
}

/** Error RFC 9457 devuelto por el backend. */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: { field: string; message: string }[];
}

// ---------------------------------------------------------------- Fase 2

export interface CashRegister {
  id: string;
  branchId: string;
  code: string;
  name: string;
  active: boolean;
  /** Compartida: una persona la abre y los demás de la sucursal venden en ella (decisión 256). */
  shared: boolean;
}

export interface BranchInput {
  name: string;
  address: string | null;
  cityCode: string | null;
  phone: string | null;
}

/**
 * Qué vende una sucursal (decisión 378). {@code categoryIds}: las elegidas; {@code allowedIds}: esas con sus
 * subcategorías, o null si vende todo el catálogo.
 */
export interface BranchSaleCategories {
  branchId: string;
  sellsAll: boolean;
  categoryIds: string[];
  allowedIds: string[] | null;
}

/** Asistente de nueva sucursal (decisión 378): la sucursal con su caja y, si es restaurante, mesas y carta. */
export interface BranchSetupInput extends BranchInput {
  code: string;
  /** null o vacío: sin caja propia. */
  registerName: string | null;
  zoneName: string | null;
  tables: number;
  menuCategoryIds: string[];
  sellsAll: boolean;
  saleCategoryIds: string[];
}

export interface BranchSetupResult {
  branch: Branch;
  cashRegisterId: string | null;
  zoneId: string | null;
  tables: number;
  menuId: string | null;
  /** Lo que no se pudo hacer (p. ej. la carta sin plan Empresa). */
  notes: string[];
}

export interface Permission {
  code: string;
  module: string;
  description: string;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string | null;
  systemRole: boolean;
  /** false solo para OWNER. */
  editable: boolean;
  permissions: string[];
  memberCount: number;
}

export interface RoleInput {
  name: string;
  description: string | null;
  permissions: string[];
}

export interface RoleRef {
  id: string;
  code: string;
  name: string;
}

export interface BranchRef {
  id: string;
  code: string;
  name: string;
}

export interface Member {
  id: string;
  displayName: string;
  email: string | null;
  active: boolean;
  owner: boolean;
  roles: RoleRef[];
  branches: BranchRef[];
  defaultBranchId: string | null;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

export interface Invitation {
  id: string;
  email: string;
  status: InvitationStatus;
  expired: boolean;
  expiresAt: string;
  createdAt: string;
  invitedByName: string | null;
  roles: RoleRef[];
  branches: BranchRef[];
}

export interface InvitationCreated {
  invitation: Invitation;
  /** Se entrega una sola vez; con él se arma el enlace. */
  token: string;
}

export interface InvitationPreview {
  tenantName: string;
  email: string;
  invitedByName: string | null;
  status: InvitationStatus;
  expired: boolean;
  expiresAt: string;
}

export interface InvitationAccepted {
  tenantId: string;
  tenantName: string;
}

export interface BusinessSettings {
  allowNegativeStock: boolean;
  pricesIncludeTax: boolean;
  timezone: string;
  currency: string;
  receiptFooter: string;
  /** Encabezado libre de los documentos (decisión 331): NIT, dirección, celular…, un dato por renglón. */
  receiptHeader: string;
  maxDiscountPercent: number;
  /** Resumen de cada cierre de caja al correo del dueño (decisión 253). */
  cashCloseEmail: boolean;
  /** Días de vigencia y condiciones por defecto de una cotización nueva (decisión 260). */
  quoteValidityDays: number;
  quoteTerms: string;
  /** Propina que se sugiere al cobrar una mesa (Fase 12b-5), 0 a 20 %; 0 = no se sugiere. */
  tipPercent: number;
  /** Meses de anticipación del aviso de vencimiento de un lote (Fase 13-3), 1 a 12. */
  expiryAlertMonths: number;
  /** Recordatorio de fiado por WhatsApp con {cliente}, {saldo}…; '' = el mensaje de siempre (decisión 344). */
  creditReminder?: string;
  /** Los costos se escriben con el IVA incluido; se guardan sin IVA (decisión 348). */
  costsIncludeTax?: boolean;
  /** Hora en que empieza el día del negocio, 0 (medianoche) a 11 (decisión 380). */
  dayStartHour?: number;
  /** Categorías de Vender con "Todas las categorías" (true, por defecto) o en una fila como antes (decisión 402). */
  categoryPanel?: boolean;
}

export interface Department {
  code: string;
  name: string;
}

export interface City {
  code: string;
  name: string;
  departmentCode: string;
}

// ---------------------------------------------------------------- Fase 3: catálogo

export interface Category {
  id: string;
  parentId: string | null;
  name: string;
  active: boolean;
}

export interface Unit {
  id: string;
  code: string;
  name: string;
  allowsDecimals: boolean;
  active: boolean;
}

export type TaxType = 'IVA' | 'INC' | 'EXEMPT' | 'EXCLUDED';

export interface Tax {
  id: string;
  code: string;
  name: string;
  type: TaxType;
  rate: number;
  active: boolean;
}

export interface PriceList {
  id: string;
  code: string;
  name: string;
  defaultList: boolean;
  active: boolean;
}

export interface ProductConversion {
  unitId: string;
  unitCode: string | null;
  factor: number;
  salePrice: number | null;
  effectivePrice: number | null;
}

export interface ProductBarcode {
  barcode: string;
  unitId: string | null;
  unitCode: string | null;
  internal: boolean;
}

export interface ProductListPrice {
  priceListId: string;
  priceListName: string | null;
  unitId: string;
  unitCode: string | null;
  price: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  baseUnitId: string;
  baseUnitCode: string | null;
  taxId: string;
  taxCode: string | null;
  taxType: TaxType | null;
  taxRate: number | null;
  cost: number;
  /** El costo lo calcula el inventario (promedio ponderado); igual se puede cambiar a mano (decisión 334). */
  costLocked: boolean;
  salePrice: number;
  trackInventory: boolean;
  /** Precio libre (decisión 253): se pide el precio al vender; salePrice es el sugerido. */
  openPrice?: boolean;
  tracksLots: boolean;
  active: boolean;
  conversions: ProductConversion[];
  barcodes: ProductBarcode[];
  listPrices: ProductListPrice[];
  /** Talla de un modelo (fase 8d): el modelo, la talla y el color; null en un producto normal. */
  modelId?: string | null;
  variantSize?: string | null;
  variantColor?: string | null;
  /** Resumen de la ficha del medicamento (Fase 13-1, decisión 279); null si no tiene ficha. */
  medicine?: MedicineBadge | null;
}

export type MedicineKind = 'MEDICINE' | 'PHYTOTHERAPEUTIC' | 'MEDICAL_DEVICE' | 'COSMETIC' | 'SUPPLEMENT' | 'OTHER';
export type SaleCondition = 'OTC' | 'PRESCRIPTION' | 'CONTROLLED' | 'STATE_MONOPOLY';

export interface MedicineBadge {
  kind: MedicineKind;
  saleCondition: SaleCondition | null;
  activeIngredients: string | null;
  antibiotic: boolean;
  coldChain: boolean;
  unitSale: boolean;
  /** Vencimiento del lote que sale primero (Fase 13-3) y si está dentro del aviso de Ajustes. */
  nextExpiration?: string | null;
  expiringSoon?: boolean;
}

export interface ProductInput {
  sku: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  baseUnitId: string;
  taxId: string;
  cost: number;
  salePrice: number;
  trackInventory: boolean;
  openPrice?: boolean;
  conversions: { unitId: string; factor: number; salePrice: number | null }[];
  barcodes: { barcode: string; unitId: string | null; internal: boolean }[];
  listPrices: { priceListId: string; unitId: string; price: number }[];
}

export interface ImportRowError {
  row: number;
  message: string;
}

export interface ImportReport {
  totalRows: number;
  toCreate: number;
  toUpdate: number;
  newCategories: string[];
  errors: ImportRowError[];
  applied: boolean;
  /** Listas de precios que se crean por su columna precio_<lista> (decisión 381). */
  newPriceLists?: string[];
}

// ---------------------------------------------------------------- Fase 3: terceros

export type PersonType = 'NATURAL' | 'LEGAL';
export type DocumentType = 'CC' | 'CE' | 'NIT' | 'PASSPORT' | 'TI' | 'PEP' | 'PPT' | 'TE' | 'RC' | 'NUIP' | 'FOREIGN_ID'
  | 'FOREIGN_NIT';

export interface Party {
  id: string;
  personType: PersonType;
  documentType: DocumentType;
  documentNumber: string;
  verificationDigit: number | null;
  formattedDocument: string;
  displayName: string;
  firstNames: string | null;
  lastNames: string | null;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  cityCode: string | null;
  active: boolean;
  system: boolean;
  priceListId: string | null;
  priceListName: string | null;
  creditLimit: number | null;
  alsoCustomer: boolean;
  alsoSupplier: boolean;
}

export interface PartyInput {
  personType: PersonType;
  documentType: DocumentType;
  documentNumber: string;
  verificationDigit: number | null;
  firstNames: string | null;
  lastNames: string | null;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  cityCode: string | null;
  /** Solo clientes. */
  priceListId?: string | null;
  creditLimit?: number | null;
}

// ---------------------------------------------------------------- Fase 4: inventario

export type StockStatus = 'LOW' | 'OK' | 'OVER';
export type MovementType =
  | 'INITIAL'
  | 'PURCHASE'
  | 'SALE'
  | 'SALE_VOID'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RETURN'
  | 'DISPOSAL'
  | 'SUPPLIER_RETURN'
  /** Cambio del costo a mano o por importación (decisión 334): cantidad 0. */
  | 'COST_CHANGE';
export type InventoryDocumentType = 'INITIAL' | 'ADJUSTMENT' | 'TRANSFER' | 'COUNT' | 'DISPOSAL';
export type Direction = 'IN' | 'OUT';

export interface StockRow {
  branchId: string;
  productId: string;
  sku: string;
  name: string;
  unitCode: string;
  quantity: number;
  minStock: number | null;
  maxStock: number | null;
  status: StockStatus;
  averageCost: number;
  stockValue: number;
}

export interface StockAlert {
  branchId: string;
  branchName: string | null;
  productId: string;
  sku: string;
  name: string;
  unitCode: string;
  quantity: number;
  minStock: number;
}

export interface KardexRow {
  entryNo: number;
  createdAt: string;
  branchId: string;
  branchName: string | null;
  type: MovementType;
  quantity: number;
  unitCost: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  documentNumber: number | null;
  reason: string | null;
  createdByName: string | null;
  /** Lote del movimiento (Fase 13-3). */
  lotNumber?: string | null;
}

export interface InventoryDocumentLine {
  lineNo: number;
  productId: string;
  sku: string | null;
  name: string | null;
  unitId: string;
  unitCode: string | null;
  quantity: number;
  factor: number;
  baseQuantity: number;
  direction: Direction | null;
  unitCost: number | null;
  expectedQuantity: number | null;
  countedQuantity: number | null;
  difference: number | null;
  lotNumber?: string | null;
  expirationDate?: string | null;
}

export interface InventoryDocument {
  id: string;
  number: number;
  type: InventoryDocumentType;
  branchId: string;
  branchName: string | null;
  targetBranchId: string | null;
  targetBranchName: string | null;
  reason: string | null;
  notes: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  lineCount: number;
  lines: InventoryDocumentLine[];
  /** Acta de baja (Fase 13-3): cómo se dispuso y quién lo presenció. */
  disposalMethod?: string | null;
  witnessName?: string | null;
}

export interface InventoryLineInput {
  productId: string;
  unitId: string | null;
  quantity: number;
  direction?: Direction | null;
  unitCost?: number | null;
  /** Conteos: existencia en unidad base que mostraba el sistema al empezar a contar ese producto. */
  expectedQuantity?: number | null;
  /** Lote (Fase 13-3) y su vencimiento si es nuevo. */
  lotNumber?: string | null;
  expirationDate?: string | null;
}

export interface ProductLookup {
  productId: string;
  sku: string;
  name: string;
  unitId: string;
  unitCode: string;
  factor: number;
  price: number;
  priceListId: string | null;
  fromList: boolean;
  taxId: string;
  taxType: TaxType;
  taxRate: number;
  trackInventory: boolean;
  /** Precio libre: el POS pide el precio al agregarlo. */
  openPrice?: boolean;
  /** Etiqueta de báscula (fase 8e): el peso (cantidad) o el valor en pesos; null con un código normal. */
  scaleQuantity?: number | null;
  scaleAmount?: number | null;
}

// ---------------------------------------------------------------- Caja (Fase 5)

export type CashSessionStatus = 'OPEN' | 'CLOSED';
export type CashMovementType =
  | 'SALE'
  | 'SALE_VOID'
  | 'INCOME'
  | 'EXPENSE'
  | 'WITHDRAWAL'
  | 'CREDIT_PAYMENT'
  | 'CREDIT_PAYMENT_VOID'
  | 'ORDER_PAYMENT'
  | 'ORDER_REFUND'
  | 'TIP'
  | 'TIP_VOID'
  | 'TIP_PAYOUT'
  | 'SUPPLIER_PAYMENT'
  | 'EXPENSE_VOID';
export type ManualCashMovementType = 'INCOME' | 'EXPENSE' | 'WITHDRAWAL';

export interface PaymentMethod {
  id: string;
  code: string;
  name: string;
  affectsCash: boolean;
  requiresReference: boolean;
}

export interface RegisterOption {
  id: string;
  code: string;
  name: string;
  branchId: string;
  branchName: string;
  busy: boolean;
  busyBy: string | null;
  shared: boolean;
  /** Sesión abierta de una caja compartida: el usuario puede unirse para vender en ella. */
  openSessionId: string | null;
}

export interface CashSession {
  id: string;
  cashRegisterId: string;
  registerCode: string | null;
  registerName: string | null;
  branchId: string;
  branchName: string | null;
  status: CashSessionStatus;
  openedBy: string;
  openedByName: string | null;
  openedAt: string;
  openingAmount: number;
  openingNotes: string | null;
  closedAt: string | null;
  closedBy: string | null;
  closedByName: string | null;
  countedAmount: number | null;
  /** Solo con el permiso cash:audit (cierre ciego). */
  expectedAmount: number | null;
  difference: number | null;
  closingNotes: string | null;
  /** La abrió el usuario actual (si no, se unió a ella porque es compartida). */
  mine: boolean;
  shared: boolean;
}

export interface CashMovement {
  entryNo: number | null;
  id: string;
  type: CashMovementType;
  amount: number;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface MethodTotal {
  paymentMethodId: string;
  code: string | null;
  name: string | null;
  amount: number;
  count: number;
}

export interface CashSection {
  opening: number;
  sales: number;
  voidRefunds: number;
  incomes: number;
  expenses: number;
  withdrawals: number;
  /** Abonos de fiado en efectivo menos los anulados (decisión 255). */
  creditPayments: number | null;
  /** Anticipos de pedidos en efectivo menos devoluciones (decisión 258). */
  orderPayments: number | null;
  expected: number | null;
  counted: number | null;
  difference: number | null;
  /** Propinas en efectivo (menos las de ventas anuladas) y entregadas al equipo (Fase 12b-5). */
  tips?: number | null;
  tipPayouts?: number | null;
  /** Pagos a proveedores en efectivo (Fase 13-2, decisión 280). */
  supplierPayments?: number | null;
}

export interface CashReport {
  session: CashSession;
  salesCount: number;
  salesTotal: number;
  voidedCount: number;
  voidedTotal: number;
  netSales: number;
  byMethod: MethodTotal[];
  voidsHereCount: number;
  /** Ventas de esta caja anuladas después de cerrarla: no cambian el cierre (se informan aparte). */
  voidedAfterCloseCount: number;
  voidedAfterCloseTotal: number;
  cash: CashSection;
  auditView: boolean;
}

// ---------------------------------------------------------------- Ventas (Fase 5)

export type SaleStatus = 'COMPLETED' | 'VOIDED';

export interface SaleRow {
  id: string;
  documentNumber: string;
  number: number;
  status: SaleStatus;
  createdAt: string;
  branchId: string;
  branchName: string | null;
  cashRegisterId: string;
  registerCode: string | null;
  customerName: string;
  customerDocument: string;
  total: number;
  itemCount: number;
  createdBy: string;
  createdByName: string | null;
}

export interface SaleItem {
  lineNo: number;
  productId: string;
  sku: string;
  name: string;
  unitId: string;
  unitCode: string;
  quantity: number;
  unitPrice: number;
  grossAmount: number;
  discountPercent: number;
  discountAmount: number;
  taxType: string;
  taxRate: number;
  taxableBase: number;
  taxAmount: number;
  total: number;
  /** Fase 12b-1: nota de la línea y adiciones (su precio ya va en el precio unitario). */
  note?: string | null;
  modifiers?: SaleItemModifier[];
}

export interface SaleItemModifier {
  groupName: string;
  optionName: string;
  quantity: number;
  unitPrice: number;
}

export interface SalePayment {
  lineNo: number;
  paymentMethodId: string;
  methodCode: string;
  methodName: string;
  amount: number;
  tendered: number;
  reference: string | null;
}

export interface SaleTax {
  taxId: string;
  taxType: string;
  taxRate: number;
  taxableBase: number;
  taxAmount: number;
}

export interface ReceiptHeader {
  businessName: string | null;
  branchName: string | null;
  branchAddress: string | null;
  branchPhone: string | null;
  registerCode: string | null;
  registerName: string | null;
  footer: string | null;
  timezone: string | null;
  /** Encabezado libre del negocio (decisión 331): reemplaza la dirección y el teléfono de la sede. */
  header?: string | null;
}

export interface Sale {
  id: string;
  documentNumber: string;
  prefix: string;
  number: number;
  status: SaleStatus;
  createdAt: string;
  branchId: string;
  cashRegisterId: string;
  cashSessionId: string;
  customerId: string;
  customerDocumentType: string;
  customerDocumentNumber: string;
  customerVerificationDigit: number | null;
  customerName: string;
  pricesIncludeTax: boolean;
  grossTotal: number;
  discountTotal: number;
  subtotal: number;
  taxTotal: number;
  total: number;
  paidTotal: number;
  changeAmount: number;
  notes: string | null;
  createdBy: string;
  createdByName: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  items: SaleItem[];
  payments: SalePayment[];
  taxes: SaleTax[];
  receipt: ReceiptHeader;
  /** Propina voluntaria (Fase 12b-5): aparte del total, sin impuestos. */
  tip?: SaleTip | null;
  /** Cobro de una mesa partido entre cajas (decisión 294): la carta de esta parte ("Piso 2"). */
  splitLabel?: string | null;
  /** Todas las partes del mismo cobro, en orden (también esta); null si no se partió. */
  together?: Sale[] | null;
  /** Número provisional si se vendió sin internet (decisión 332). */
  offlineNumber?: string | null;
  /** Venta hecha sin internet que aún no llega al servidor (solo en el equipo, decisión 332). */
  pendingSync?: boolean;
}

export interface SaleTip {
  amount: number;
  methodName: string;
  voided: boolean;
}

export interface PosConfig {
  pricesIncludeTax: boolean;
  maxDiscountPercent: number;
  allowNegativeStock: boolean;
  currency: string;
  receiptFooter: string | null;
  businessName: string;
  finalConsumerId: string;
  /** Propina sugerida al cobrar una mesa (Fase 12b-5); 0 = no se sugiere. */
  tipPercent?: number;
  /** Encabezado libre del negocio (decisión 331), para el tiquete hecho sin internet (decisión 332). */
  receiptHeader?: string | null;
  /** Categorías con "Todas las categorías" (true) o en una fila deslizable (decisión 402); sin dato, true. */
  categoryPanel?: boolean;
}

export interface SaleItemInput {
  productId: string;
  unitId: string | null;
  quantity: number;
  discountPercent: number | null;
  /** Precio del producto (sin adiciones) que muestra la pantalla: si el vigente es otro, el backend responde 409. */
  unitPrice: number | null;
  /** Adiciones (Fase 12b-1): la opción y cuántas veces; el precio lo pone el servidor. */
  modifiers?: { optionId: string; quantity: number }[];
  /** Nota de la línea ("sin cebolla"). */
  note?: string | null;
}

export interface SalePaymentInput {
  paymentMethodId: string;
  amount: number;
  reference: string | null;
}

export interface SaleInput {
  customerId: string | null;
  items: SaleItemInput[];
  payments: SalePaymentInput[];
  expectedTotal: number | null;
  notes: string | null;
  /** Confirmación de la fórmula (Fase 13-4) si la venta lleva medicamentos bajo fórmula. */
  dispensation?: DispensationInput | null;  /** Venta hecha sin internet que el equipo envía al volver la conexión (decisión 332). */
  offline?: { number: string; soldAt: string } | null;
}

/** Detalle del 409 cuando cambiaron precios. */
export interface PriceChange {
  line: number;
  sku: string;
  name: string;
  expectedPrice: number;
  currentPrice: number;
}

// ---------------------------------------------------------------- Reportes (Fase 6)

export interface ReportSummary {
  from: string;
  to: string;
  salesCount: number;
  grossTotal: number;
  discountTotal: number;
  subtotal: number;
  taxTotal: number;
  total: number;
  averageTicket: number;
  cost: number;
  profit: number;
  marginPercent: number;
  voidedCount: number;
  voidedTotal: number;
  /** Pedidos tomados en el periodo (sin anulados): no son ventas hasta entregarse (decisión 375). */
  ordersCount: number;
  ordersTotal: number;
  /** Anticipos de pedidos recibidos en el periodo, neto de devoluciones. */
  depositsTotal: number;
  /** Lo que las ventas del periodo (entregas de pedidos) pagaron con anticipos recibidos antes (decisión 398). */
  appliedDepositsTotal: number;
  /** Total vendido contando los pedidos en el mes en que se pagan: total − anticipos aplicados + anticipos recibidos. */
  paidTotal: number;
}

/** Fila agrupada por día, sucursal o vendedor. */
export interface SalesReportRow {
  key: string;
  label: string;
  salesCount: number;
  subtotal: number;
  taxTotal: number;
  total: number;
  averageTicket: number;
  cost: number;
  profit: number;
  marginPercent: number;
}

export interface PaymentReportRow {
  paymentMethodId: string;
  code: string;
  name: string;
  count: number;
  amount: number;
}

export interface ProductReportRow {
  productId: string;
  sku: string;
  name: string;
  categoryName: string | null;
  unitCode: string;
  quantity: number;
  subtotal: number;
  total: number;
  cost: number;
  profit: number;
  marginPercent: number;
}

export interface CategoryReportRow {
  categoryId: string | null;
  categoryName: string;
  subtotal: number;
  total: number;
  cost: number;
  profit: number;
  marginPercent: number;
}

export interface TaxReportRow {
  taxType: string;
  taxRate: number;
  salesCount: number;
  taxableBase: number;
  taxAmount: number;
}

export interface InventoryValuationRow {
  branchId: string;
  branchName: string;
  productId: string;
  sku: string;
  name: string;
  categoryName: string | null;
  unitCode: string;
  quantity: number;
  averageCost: number;
  value: number;
}

export interface InventoryValuation {
  rows: InventoryValuationRow[];
  totalValue: number;
  productCount: number;
}

/** Producto con existencia que no se vende hace {@code days} días (decisión 254); lastSaleAt null = nunca. */
export interface SlowMoverRow {
  branchId: string;
  branchName: string;
  productId: string;
  sku: string;
  name: string;
  categoryName: string | null;
  unitCode: string;
  quantity: number;
  averageCost: number;
  value: number;
  lastSaleAt: string | null;
}

export interface SlowMovers {
  days: number;
  rows: SlowMoverRow[];
  totalValue: number;
  productCount: number;
}

export interface Dashboard {
  date: string;
  today: ReportSummary;
  yesterdayTotal: number;
  byHour: { hour: number; salesCount: number; total: number }[];
  last7Days: { date: string; salesCount: number; total: number }[];
  topProducts: ProductReportRow[];
  byPaymentMethod: PaymentReportRow[];
}

export interface MyDay {
  date: string;
  salesCount: number;
  total: number;
  averageTicket: number;
  byPaymentMethod: PaymentReportRow[];
}

// ---------------------------------------------------------------- Fase 8b: suscripciones

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED';
export type BillingCycle = 'MONTHLY' | 'ANNUAL';

/** Funciones que dependen del plan (decisión 288). */
export type PlanFeature = 'PURCHASES' | 'DIRECT_PRINT' | 'AUDIT' | 'TRANSFERS' | 'ZONE_REGISTERS' | 'AI';

export interface Plan {
  code: string;
  name: string;
  maxBranches: number | null;
  maxUsers: number | null;
  maxRegisters: number | null;
  monthlyPrice: number | null;
  annualPrice: number | null;
  active: boolean;
  /** Módulos y funciones que incluye (decisión 288). */
  modules: string[];
  features: PlanFeature[];
  /** Plan anterior (Básico, Pro): solo para quienes ya lo tenían. */
  legacy: boolean;
}

/** Tope al mes de una función del adicional Aska (decisión 295), igual para todos los que lo tienen. */
export interface AiAllowance {
  code: string;
  name: string;
  monthlyLimit: number;
}

/** Lo que el administrador le dio de más a un negocio; until null = sin fin. note: solo en la consola. */
export interface SubscriptionExtras {
  modules: string[];
  features: PlanFeature[];
  branches: number;
  registers: number;
  users: number;
  /** Lecturas con IA de más por mes (decisión 295). */
  invoiceScans: number;
  note: string | null;
  until: string | null;
  active: boolean;
}

/** Lo que el negocio puede usar hoy: plan + extras vigentes. Límites null = sin límite. */
export interface Entitled {
  maxBranches: number | null;
  maxUsers: number | null;
  maxRegisters: number | null;
  modules: string[];
  features: PlanFeature[];
  /** Facturas con IA al mes: 0 sin el adicional Aska (decisión 295). */
  maxInvoiceScans: number;
}

export interface SubscriptionPayment {
  id: string;
  planCode: string;
  billingCycle: BillingCycle;
  periods: number;
  amount: number;
  method: string;
  reference: string | null;
  notes: string | null;
  periodStart: string;
  periodEnd: string;
  source: 'PAYMENT' | 'CODE';
  createdAt: string;
}

export interface Subscription {
  tenantId: string;
  tradeName: string;
  plan: Plan;
  status: SubscriptionStatus;
  trial: boolean;
  billingCycle: BillingCycle;
  startedAt: string;
  endsAt: string;
  graceEndsAt: string | null;
  daysLeft: number;
  /** invoiceScans: facturas leídas con IA este mes. */
  usage: { branches: number; users: number; registers: number; invoiceScans: number };
  /** Instrucciones de pago configuradas en el servidor. */
  paymentInstructions: string;
  payments: SubscriptionPayment[];
  entitled: Entitled;
  extras: SubscriptionExtras;
  /** Clientes de antes de los planes nuevos: su precio se mantiene hasta esta fecha. */
  priceLockedUntil: string | null;
  /** Lo comprado aparte del plan, con su vencimiento (decisión 302). */
  addons: SubscriptionAddon[];
  /** Puede empezar la prueba gratis de Aska (una sola vez). */
  aiTrialAvailable: boolean;
}

export interface SubscriptionAddon {
  code: string;
  kind: 'FEATURE' | 'MODULE' | 'BRANCH' | 'REGISTER' | 'USER';
  ref: string | null;
  name: string;
  quantity: number;
  endsAt: string;
  trial: boolean;
  active: boolean;
}

export interface SubscriptionRow {
  tenantId: string;
  slug: string;
  tradeName: string;
  tenantStatus: TenantStatus;
  ownerEmail: string;
  ownerName: string;
  planCode: string;
  planName: string;
  status: SubscriptionStatus;
  trial: boolean;
  endsAt: string;
  daysLeft: number;
}

export type ActivationCodeStatus = 'AVAILABLE' | 'USED' | 'EXPIRED' | 'REVOKED';

export interface ActivationCode {
  id: string;
  hint: string;
  planCode: string;
  planName: string;
  months: number;
  note: string | null;
  status: ActivationCodeStatus;
  expiresAt: string;
  createdAt: string;
  usedAt: string | null;
  usedTenantName: string | null;
}

export interface CreatedCodes {
  codes: string[];
  details: ActivationCode[];
}

export interface PaymentInput {
  planCode: string;
  billingCycle: BillingCycle;
  periods: number;
  amount: number;
  method: string;
  reference?: string | null;
  notes?: string | null;
}

export interface PlanInput {
  name: string;
  maxBranches: number | null;
  maxUsers: number | null;
  maxRegisters: number | null;
  modules: string[];
  features: PlanFeature[];
  monthlyPrice: number | null;
  annualPrice: number | null;
  active: boolean;
}

export interface CodeInput {
  planCode: string;
  months: number;
  validDays: number;
  note?: string | null;
  quantity: number;
}

// ---------------------------------------------------------------- Fase 8d: tallas y colores

export interface SizeEntry {
  label: string;
  /** Equivalencia en texto libre (p. ej. "EU 39"); la llena cada negocio. */
  equivalent: string | null;
}

export interface SizeScale {
  id: string;
  code: string;
  name: string;
  active: boolean;
  sizes: SizeEntry[];
}

export interface SizeScaleInput {
  name: string;
  active: boolean;
  sizes: SizeEntry[];
}

export interface ProductModelRow {
  id: string;
  skuPrefix: string;
  name: string;
  categoryName: string | null;
  salePrice: number;
  sizeScaleName: string | null;
  /** Cantidad de variantes (talla × color). */
  variants: number;
  active: boolean;
}

export interface ProductVariant {
  productId: string;
  sku: string;
  /** "Tenis Runner T38 Negro". */
  name: string;
  size: string;
  color: string | null;
  barcode: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  active: boolean;
}

export interface ProductModel {
  id: string;
  skuPrefix: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  taxId: string;
  taxCode: string | null;
  cost: number;
  salePrice: number;
  sizeScaleId: string;
  sizeScaleName: string;
  active: boolean;
  /** Tallas del modelo en el orden de la escala. */
  sizes: string[];
  /** Colores en el orden en que se crearon (vacío si el modelo no maneja colores). */
  colors: string[];
  variants: ProductVariant[];
}

export interface ProductModelInput {
  skuPrefix: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  taxId: string;
  cost: number | null;
  salePrice: number;
  sizeScaleId: string;
  sizes: string[];
  colors: string[];
}

export type ProductModelUpdate = Omit<ProductModelInput, 'skuPrefix' | 'sizeScaleId' | 'sizes' | 'colors'>;

// ---------------------------------------------------------------- Fase 8e: báscula

export type ScaleKind = 'WEIGHT' | 'PRICE';

export interface ScaleFormat {
  enabled: boolean;
  /** 2 o 20–28 (29 es el de los códigos internos). */
  prefix: string;
  pluDigits: number;
  kind: ScaleKind;
  /** Decimales del peso (3 = gramos → kg); con precio, 0. */
  decimals: number;
}

export interface ScalePlu {
  plu: string;
  productId: string;
  sku: string;
  name: string;
  unitCode: string | null;
}

// ---------------------------------------------------------------- fiado (decisión 255)

/** Código del medio de pago "Fiado". */
export const CREDIT_METHOD_CODE = 'CREDIT';

/** Código del medio de pago "Anticipo" (lo abonado a un pedido, se aplica al entregarlo; decisión 258). */
export const DEPOSIT_METHOD_CODE = 'DEPOSIT';

/**
 * Código del medio de pago "Retención" (decisión 322): lo que el cliente retuvo. No sale en las listas de medios
 * ({@code CashApi.paymentMethods}); se agrega con el recuadro de retención.
 */
export const WITHHOLDING_METHOD_CODE = 'WITHHOLDING';

/**
 * Cuenta de fiado de un cliente. {@code balance} positivo = debe; negativo = saldo a favor. {@code available}: lo que
 * todavía se le puede fiar. La deuda por antigüedad supone que los abonos pagan primero lo más viejo.
 */
export interface CreditAccount {
  customerId: string;
  name: string;
  documentType: DocumentType;
  formattedDocument: string;
  phone: string | null;
  active: boolean;
  creditLimit: number;
  balance: number;
  available: number;
  oldestDebtAt: string | null;
  upTo30Days: number;
  from31To60Days: number;
  over60Days: number;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | null;
}

export interface CreditSummary {
  totalBalance: number;
  customers: number;
  upTo30Days: number;
  from31To60Days: number;
  over60Days: number;
  overLimit: number;
}

export type CreditEntryType = 'SALE' | 'SALE_VOID' | 'PAYMENT' | 'PAYMENT_VOID';

export interface CreditEntry {
  id: string;
  entryNo: number;
  type: CreditEntryType;
  /** Con signo: positivo aumenta la deuda. */
  amount: number;
  balanceAfter: number;
  saleId: string | null;
  saleNumber: string | null;
  paymentId: string | null;
  methodCode: string | null;
  methodName: string | null;
  reference: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
  voided: boolean;
  voidReason: string | null;
  voidedAt: string | null;
}

export interface CreditPaymentInput {
  amount: number;
  paymentMethodId: string;
  reference: string | null;
  notes: string | null;
}

// ---------------------------------------------------------------- pedidos por encargo (decisión 258)

export type OrderStatus = 'OPEN' | 'DELIVERED' | 'CANCELLED';
export type OrderFilter = 'OPEN' | 'OVERDUE' | 'DELIVERED' | 'CANCELLED' | 'ALL';
export type OrderPaymentType = 'DEPOSIT' | 'REFUND' | 'APPLIED' | 'APPLIED_VOID';

export interface OrderItem {
  id: string;
  lineNo: number;
  productId: string;
  sku: string;
  productName: string;
  unitCode: string;
  description: string | null;
  /** Medidas en metros (las dos o ninguna); con medidas, la cantidad es el área en m². */
  width: number | null;
  length: number | null;
  quantity: number;
  unitPrice: number;
  total: number;
  delivered: boolean;
  saleId: string | null;
  saleNumber: string | null;
  deliveredAt: string | null;
  /** Base gravable e IVA de la línea pendiente (nulos si ya se entregó): base de las retenciones (decisión 322). */
  taxBase: number | null;
  iva: number | null;
}

export interface OrderPayment {
  id: string;
  entryNo: number;
  type: OrderPaymentType;
  /** Con signo: positivo aumenta el anticipo disponible. */
  amount: number;
  methodCode: string | null;
  methodName: string | null;
  reference: string | null;
  notes: string | null;
  saleId: string | null;
  saleNumber: string | null;
  createdByName: string | null;
  createdAt: string;
}

/**
 * Pedido. {@code pendingTotal}: lo que falta entregar; {@code depositAvailable}: anticipo aún sin aplicar;
 * {@code balanceDue}: lo que falta por pagar; {@code deposited}: anticipos recibidos menos devoluciones.
 */
export interface Order {
  id: string;
  number: string;
  status: OrderStatus;
  customerId: string;
  customerName: string;
  customerDocument: string;
  customerPhone: string | null;
  dueDate: string;
  overdue: boolean;
  address: string | null;
  notes: string | null;
  total: number;
  deliveredTotal: number;
  pendingTotal: number;
  deposited: number;
  depositAvailable: number;
  balanceDue: number;
  createdByName: string | null;
  createdAt: string;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: OrderItem[];
  payments: OrderPayment[];
  /** Base gravable e IVA de lo que falta entregar (decisión 322). */
  pendingTaxBase: number;
  pendingIva: number;
  /** Ruta abierta en que va el pedido (decisión 401). */
  routeId: string | null;
  routeNumber: string | null;
}

export interface OrderRow {
  id: string;
  number: string;
  status: OrderStatus;
  customerId: string;
  customerName: string;
  dueDate: string;
  overdue: boolean;
  total: number;
  deposited: number;
  balanceDue: number;
  itemCount: number;
  deliveredCount: number;
  createdAt: string;
  /** Ruta abierta en que va el pedido (decisión 401). */
  routeId: string | null;
  routeNumber: string | null;
}

export interface OrderSummary {
  open: number;
  overdue: number;
  dueToday: number;
  dueSoon: number;
  balanceDue: number;
}

export interface OrderItemInput {
  productId: string;
  description: string | null;
  width: number | null;
  length: number | null;
  quantity: number | null;
  unitPrice: number;
}

export interface OrderInput {
  customerId: string | null;
  dueDate: string;
  address: string | null;
  notes: string | null;
  items: OrderItemInput[];
}

export interface OrderPaymentInput {
  amount: number;
  paymentMethodId: string;
  reference: string | null;
  notes: string | null;
  /** Lo que el cliente retuvo de este abono (decisión 322); {@code amount} es lo que pagó. */
  withholdings?: WithholdingLine[];
}

export interface OrderDeliverPayment {
  paymentMethodId: string;
  amount: number;
  reference: string | null;
  /** Solo en la línea "Retención" (decisión 322). */
  withholdings?: WithholdingLine[];
}

export interface OrderDelivery {
  order: Order;
  saleId: string;
}

/** Cuánto se entregó de una línea cuando fue menos de lo pedido (decisión 401). */
export interface OrderDeliverQuantity {
  itemId: string;
  quantity: number;
}

// ---------------------------------------------------------------- rutas de entrega (decisión 401)

export type RouteStatus = 'OPEN' | 'CLOSED';
export type RouteFilter = 'OPEN' | 'CLOSED' | 'ALL';
export type RouteStopResult = 'PENDING' | 'DELIVERED' | 'PARTIAL' | 'NOT_DELIVERED';

export interface RouteRow {
  id: string;
  number: string;
  status: RouteStatus;
  routeDate: string;
  zone: string | null;
  driverName: string;
  stops: number;
  delivered: number;
  partial: number;
  notDelivered: number;
  pending: number;
  closedAt: string | null;
}

export interface RouteStop {
  id: string;
  position: number;
  result: RouteStopResult;
  note: string | null;
  settledAt: string | null;
  saleNumbers: string[];
  order: Order;
}

export interface RouteMethodTotal {
  code: string;
  name: string;
  affectsCash: boolean;
  amount: number;
}

/**
 * {@code toCollect}: lo que falta por pagar de las paradas sin marcar; {@code cash}: el efectivo que entró con las
 * entregas (lo que entrega el repartidor); {@code deliveredValue}: todo lo cobrado en las entregas, por cualquier medio.
 */
export interface RouteTotals {
  stops: number;
  delivered: number;
  partial: number;
  notDelivered: number;
  pending: number;
  toCollect: number;
  deliveredValue: number;
  cash: number;
  methods: RouteMethodTotal[];
}

export interface DeliveryRoute {
  id: string;
  number: string;
  status: RouteStatus;
  routeDate: string;
  zone: string | null;
  driverName: string;
  driverPhone: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
  closedByName: string | null;
  closedAt: string | null;
  stops: RouteStop[];
  totals: RouteTotals;
}

export interface RouteInput {
  routeDate: string;
  zone: string | null;
  driverName: string;
  driverPhone: string | null;
  notes: string | null;
  orderIds?: string[];
}

export interface AvailableOrder {
  id: string;
  number: string;
  customerName: string;
  customerPhone: string | null;
  address: string | null;
  dueDate: string;
  overdue: boolean;
  pendingTotal: number;
  balanceDue: number;
  pendingItems: number;
}

// ---------------------------------------------------------------- cotizaciones (decisión 260)

export type QuoteStatus = 'OPEN' | 'ACCEPTED' | 'REJECTED';
/** OPEN = vigentes (abiertas y sin vencer); EXPIRED = abiertas con la fecha pasada. */
export type QuoteFilter = 'OPEN' | 'EXPIRED' | 'ACCEPTED' | 'REJECTED' | 'ALL';
export type QuoteConversion = 'ORDER' | 'SALE';

export interface QuoteItem {
  id: string;
  lineNo: number;
  productId: string;
  sku: string;
  productName: string;
  unitCode: string;
  description: string | null;
  width: number | null;
  length: number | null;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  total: number;
  /** Base gravable e IVA de la línea (decisión 322). */
  taxBase: number;
  iva: number;
}

/** Cotización para un cliente registrado ({@code customerId}) o para un prospecto (nombre y teléfono). */
export interface Quote {
  id: string;
  number: string;
  status: QuoteStatus;
  expired: boolean;
  customerId: string | null;
  customerName: string | null;
  customerDocument: string | null;
  customerPhone: string | null;
  prospectName: string | null;
  prospectPhone: string | null;
  validUntil: string;
  notes: string | null;
  terms: string | null;
  total: number;
  createdByName: string | null;
  createdAt: string;
  convertedType: QuoteConversion | null;
  convertedId: string | null;
  convertedNumber: string | null;
  convertedAt: string | null;
  rejectedAt: string | null;
  rejectReason: string | null;
  items: QuoteItem[];
}

export interface QuoteRow {
  id: string;
  number: string;
  status: QuoteStatus;
  expired: boolean;
  customerId: string | null;
  partyName: string;
  validUntil: string;
  total: number;
  itemCount: number;
  convertedType: QuoteConversion | null;
  convertedNumber: string | null;
  createdAt: string;
}

export interface QuoteConfig {
  validityDays: number;
  terms: string;
  pricesIncludeTax: boolean;
  maxDiscountPercent: number;
  /** Encabezado del PDF: nombre comercial y dirección y teléfono de la sede principal. */
  businessName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  /** Encabezado libre del negocio (decisión 331). */
  header?: string | null;
}

export interface QuoteItemInput {
  productId: string;
  description: string | null;
  width: number | null;
  length: number | null;
  quantity: number | null;
  unitPrice: number;
  discountPercent: number;
}

export interface QuoteInput {
  customerId: string | null;
  prospectName: string | null;
  prospectPhone: string | null;
  validUntil: string | null;
  notes: string | null;
  terms: string | null;
  items: QuoteItemInput[];
}

export interface QuoteToOrderInput {
  customerId: string | null;
  dueDate: string;
  address: string | null;
  notes: string | null;
}

export interface QuoteSaleResult {
  quote: Quote;
  saleId: string;
}

/** Copia del catálogo para vender sin internet (decisión 332): cada producto en cada presentación. */
export interface OfflineCatalogItem {
  productId: string;
  sku: string;
  name: string;
  unitId: string;
  unitCode: string;
  factor: number;
  price: number;
  taxId: string;
  taxType: TaxType;
  taxRate: number;
  trackInventory: boolean;
  openPrice: boolean;
  allowsDecimals: boolean;
  /** SKU y códigos de barras que encuentran esta presentación. */
  codes: string[];
  /** Categoría del producto (decisión 353); null sin categoría. Las copias viejas no la traen. */
  categoryId?: string | null;
}

/** Categoría activa en la copia del catálogo (decisión 353). */
export interface OfflineCategory {
  id: string;
  parentId: string | null;
  name: string;
}

export interface OfflineCatalog {
  generatedAt: string;
  items: OfflineCatalogItem[];
  /** Las copias anteriores a la decisión 353 no la traen. */
  categories?: OfflineCategory[];
}
