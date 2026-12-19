import { focusOnDesktop } from '../../shared/touch';
import { WithholdingBoxComponent } from '../finance/withholding-box.component';
import { NO_WITHHOLDING, TaxBases, WithholdingResult, withholdingPayment } from '../finance/withholding-text';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { clearOfflineBoot, readOfflineBoot, saveOfflineBoot } from '../../core/offline/offline-boot';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { DialogComponent } from '../../shared/ui/dialog.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import {
  CREDIT_METHOD_CODE,
  WITHHOLDING_METHOD_CODE,
  DEPOSIT_METHOD_CODE,
  CashSession,
  CreditAccount,
  Party,
  PaymentMethod,
  PosConfig,
  Product,
  ProductLookup,
  ProductModel,
  ProductVariant,
  Sale,
  SaleInput,
  StockRow,
} from '../../core/api/api.models';
import { CashApi } from '../../core/api/cash.api';
import { ChargePart, DiningApi, Tab } from '../../core/api/dining.api';
import { ModifiersApi, PosModifierCatalog, PosModifierGroup } from '../../core/api/modifiers.api';
import { CatalogApi } from '../../core/api/catalog.api';
import { OrganizationApi } from '../../core/api/organization.api';
import { CreditApi } from '../../core/api/credit.api';
import { InventoryApi } from '../../core/api/inventory.api';
import { PartiesApi } from '../../core/api/parties.api';
import { SalesApi, newIdempotencyKey } from '../../core/api/sales.api';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/errors/problem';
import { OnlineService } from '../../core/network/online.service';
import { ConfirmService } from '../../shared/confirm';
import { HasPermissionDirective } from '../../shared/has-permission.directive';
import { formatCop, formatQuantity } from '../../shared/money';
import { BrandingService } from '../../core/theme/branding.service';
import { ReceiptComponent } from '../../shared/receipt/receipt.component';
import { ReceiptWidth, loadReceiptWidth, printReceipt } from '../../shared/receipt/receipt-prefs';
import { CashDrawerService } from '../../core/printing/cash-drawer.service';
import { receiptBytes, saleDate } from '../../core/printing/escpos';
import { printableLogo } from '../../core/printing/printable-logo';
import { PrintAgentService } from '../../core/printing/print-agent.service';
import { ActivatedRoute, Router } from '@angular/router';
import { ReceiptSendComponent } from '../sales/receipt-send.component';
import { grandChange, grandTotal } from '../../shared/receipt/split-receipt';
import { TourService } from '../../shared/tour/tour.service';
import {
  CartPanelComponent, LineDiscountChange, LineNoteChange, LinePriceChange, LineQuantityChange, RemovedLine,
} from './cart-panel.component';
import { loadFavorites, saveFavorites, toggleFavorite } from './favorites';
import {
  HELD_TTL_DAYS,
  HeldSale,
  MAX_HELD,
  defaultHoldLabel,
  heldAge,
  heldKey,
  loadHeld,
  newHeldSale,
  saveHeld,
} from './held-sales';
import { ModifierPick, ModifierPickerComponent } from './modifier-picker.component';
import { groupsFor, repriceModifiers } from './modifier-choice';
import { decodeParts, tabLines } from './tab-lines';
import { TipChoice, equalParts, suggestedTip, tipAmount } from './tip';
import { NewCustomerDialogComponent } from './new-customer-dialog.component';
import { OpenCashComponent } from './open-cash.component';
import { POS_SHORTCUTS, methodIcon, methodLabel } from './pos-labels';
import { POS_TOUR } from './pos-tour';
import { PosHeaderComponent } from './pos-header.component';
import { ProductGridComponent } from './product-grid.component';
import { PresentationChoice, choiceLabel, offlinePresentationChoices, presentationChoices } from './presentation-choice';
import { SearchRow, groupSearchResults, looksLikeName, pickFromMatches, searchRows } from './pos-cards';
import { OfflineCatalogService } from '../../core/offline/offline-catalog.service';
import { OfflineSalesService, isNetworkError } from '../../core/offline/offline-sales.service';
import { OfflineBarComponent } from './offline-bar.component';
import { offlineSale } from './offline-sale';
import { VariantPickerComponent } from './variant-picker.component';
import {
  CartLine,
  CartModifier,
  PaymentDraft,
  PaymentSummary,
  cartTotals,
  cashSuggestions,
  lineKey,
  linePrice,
  modifierSummary,
  parseScan,
  paymentsMissingReference,
  quantity4,
  quantityForAmount,
  stockShortages,
  summarizePayments,
} from './sale-math';
import { PesosInputDirective } from '../../shared/forms/pesos-input.directive';
import { HasUnsavedChanges, warnIfUnsaved } from '../../shared/unsaved-changes';
import { documentShortLabel } from '../../shared/document-types';
import { DispensingInfo, PharmacyApi } from '../../core/api/pharmacy.api';
import { DispensationDraft, dispensationProblem, emptyDispensation, needsDetails, toDispensationInput } from './dispensation';
import { isoDay } from '../orders/order-text';
import { deliveryLines } from '../dining/dining-labels';

/** Datos del producto que trae el precio vigente (completan las líneas que vienen de una cuenta de mesa). */
function productData(price: ProductLookup): Pick<CartLine, 'sku' | 'unitCode' | 'trackInventory' | 'factor'> {
  return { sku: price.sku, unitCode: price.unitCode, trackInventory: price.trackInventory, factor: Number(price.factor) || 1 };
}

interface CustomerChoice {
  id: string;
  name: string;
  document: string;
  priceListId: string | null;
}

/** Vender productos de precio libre escribiendo el precio (decisión 253). */
const OPEN_PRICE_PERMISSION = 'sales:open-price';

/** Páginas de existencias que se cargan como máximo (100 productos con inventario cada una). */
const STOCK_PAGES = 5;

/**
 * Pantalla de venta, pensada para tablet horizontal (1024×768) y también para escritorio con lector de códigos.
 * Izquierda: código/lector, categorías y cuadrícula de productos. Derecha: carrito, totales y Cobrar.
 * En el celular (menos de 768 px) el carrito queda debajo: arriba hay un campo grande para buscar por nombre y abajo
 * una barra fija con el total y Cobrar. "Pausar venta" guarda el carrito en este equipo (held-sales.ts).
 * El lector actúa como teclado + Enter sobre el campo de código, que recupera el foco solo.
 * Atajos: F2 buscar por nombre, F4 cobrar, Enter registrar / nueva venta, Esc cancelar, ? ver atajos.
 * Identidad parte 3 (decisión 265): sin dock; encabezado, lector, productos y venta en baldosas, y el total con
 * Cobrar en la baldosa de color de marca (como la baldosa principal del inicio).
 */
@Component({
  selector: 'app-pos',
  imports: [OfflineBarComponent, ReceiptSendComponent, WithholdingBoxComponent, FormsModule, PesosInputDirective, ButtonComponent, DialogComponent, AppInputDirective, SkeletonComponent, HasPermissionDirective,
    ReceiptComponent, PosHeaderComponent, ProductGridComponent, CartPanelComponent, OpenCashComponent,
    VariantPickerComponent, NewCustomerDialogComponent, ModifierPickerComponent],
  template: `
    <div class="min-h-dvh md:h-dvh flex flex-col gap-3 p-3 bg-ground">
      <app-pos-header [businessName]="config()?.businessName ?? ''" [session]="session()"
                      [userName]="auth.user()?.fullName ?? ''" [online]="online()" (help)="openHelp()" />
      <!-- Decisión 332: sin conexión se sigue vendiendo; las ventas se envían solas al volver el internet. -->
      <app-offline-bar class="empty:hidden" />

      @if (sessionError()) {
        <div class="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
          <i class="pi pi-wifi text-3xl text-muted" aria-hidden="true"></i>
          <p class="font-medium">No pudimos revisar tu caja.</p>
          <p class="text-sm text-muted">Revisa la conexión y vuelve a intentarlo.</p>
          <app-button label="Reintentar" icon="pi pi-refresh" (clicked)="loadSession()" />
        </div>
      } @else if (session() === undefined) {
        <div class="flex-1 flex items-center justify-center p-6" aria-busy="true">
          <app-skeleton width="20rem" height="12rem" borderRadius="1.75rem" />
        </div>
      } @else if (session() === null) {
        <app-open-cash class="flex-1 overflow-auto" (opened)="cashOpened($event)" />
      } @else {
        <!-- Cobro de una cuenta de mesa (Fase 12b-2): los productos vienen de la cuenta. -->
        @if (tab(); as t) {
          <div class="tab-banner" role="status">
            <span class="font-bold">Cobrando {{ t.label }}{{ tabParts() ? ' · una parte' : '' }}</span>
            <span class="text-sm">{{ tabParts() ? 'Solo los productos que eligió esta persona.' : 'Los productos se cambian en la cuenta.' }}</span>
            @if (otherRegister(); as cr) {
              <span class="text-sm font-semibold">
                <i class="pi pi-wallet" aria-hidden="true"></i>
                {{ cr.open ? 'La venta queda en ' + cr.name + ', la caja de ' + (t.zoneName ?? 'esa zona') + '.'
                  : cr.name + ' (la caja de ' + (t.zoneName ?? 'esa zona') + ') está cerrada: ábrela para cobrar esta mesa.' }}
              </span>
            }
            <span class="flex-1"></span>
            <button type="button" class="tool-btn" (click)="leaveTab()">
              <i class="pi pi-arrow-left" aria-hidden="true"></i>Volver a la cuenta
            </button>
          </div>
        }
        <div class="flex-1 min-h-0 flex flex-col md:flex-row gap-3">
          <section class="h-[55dvh] md:h-auto md:flex-1 min-w-0 min-h-0 flex flex-col gap-3" aria-label="Productos">
            <!-- Celular: buscar por nombre a la vista (no hay F2). El envoltorio lleva md:hidden porque .phone-search
                 fija su propio display. -->
            <div class="md:hidden shrink-0">
              <button type="button" class="phone-search" (click)="openSearch()">
                <i class="pi pi-search" aria-hidden="true"></i>
                <span>Buscar producto por nombre o código</span>
              </button>
            </div>
            <!-- Baldosa del lector: el campo de código grande y las herramientas de la venta. -->
            <div class="scan-tile">
              <!-- En el celular se busca con el botón grande de arriba: un solo campo (decisión 384). -->
              <div class="relative flex-1 min-w-0 hidden md:block" data-tour="scanner">
                <i class="pi pi-barcode absolute left-4 top-1/2 -translate-y-1/2 z-10 pointer-events-none text-brand text-lg" aria-hidden="true"></i>
                <input #scanner appInput class="scanner-input w-full h-14" [(ngModel)]="code" (keydown.enter)="scan()"
                       (ngModelChange)="codeChanged($event)" (keydown.escape)="clearTyped($event)"
                       (blur)="keepFocus()" autocomplete="off" aria-label="Escanea el código o escribe el nombre del producto"
                       [attr.inputmode]="keyboard() ? null : 'none'"
                       placeholder="Escanea el código o escribe el nombre del producto" />
              </div>
              @if (coarsePointer) {
                <button type="button" class="tool-btn max-md:!hidden" [attr.aria-pressed]="keyboard()"
                        title="Mostrar el teclado en pantalla al tocar el campo de código" (click)="toggleKeyboard()">
                  <i class="pi pi-pencil" aria-hidden="true"></i><span class="hidden sm:inline">Teclado</span>
                  <span class="sr-only sm:hidden">Mostrar teclado para escribir el código</span>
                </button>
              }
              <!-- En el celular ya está el campo grande de búsqueda (el envoltorio oculta, .tool-btn fija display). -->
              <div class="hidden md:flex">
                <button type="button" class="tool-btn" (click)="openSearch()">
                  <i class="pi pi-search" aria-hidden="true"></i>Buscar (F2)
                </button>
              </div>
              @if (held().length > 0) {
                <button type="button" class="tool-btn" [attr.aria-label]="'Ventas en espera: ' + held().length"
                        (click)="openHeld()">
                  <i class="pi pi-clock" aria-hidden="true"></i>En espera
                  <span class="held-count" aria-hidden="true">{{ held().length }}</span>
                </button>
              }
            </div>
            <app-product-grid class="flex-1" data-tour="products" [favoriteIds]="favorites()" [stock]="stock()"
                              [search]="typed()"
                              [onlyCategories]="saleCategories()" [restrictFavorites]="true"
                              [categoryPanel]="config()?.categoryPanel !== false"
                              (pick)="pickProduct($event)" (pickModel)="openModel($event.id)"
                              (favoriteToggle)="toggleFavorite($event)" />
          </section>

          <app-cart-panel id="pos-cart" class="md:w-[22rem] lg:w-[26rem] shrink-0 scroll-mt-3" data-tour="cart"
                          [lines]="lines()" [totals]="totals()"
                          [pricesIncludeTax]="config()?.pricesIncludeTax ?? true" [shortages]="shortages()"
                          [maxDiscount]="maxDiscount()" [decimalUnits]="decimalUnits()" [customerName]="customer().name"
                          [canCharge]="lines().length > 0" [lastSaleNumber]="lastSale()?.documentNumber ?? null"
                          (quantityChange)="setQuantity($event)" (discountChange)="setDiscount($event)"
                          (priceChange)="setPrice($event)" [notes]="modifierCatalog() !== null"
                          (noteChange)="setNote($event)"
                          (removeLine)="removeLine($event)" (restoreLine)="restoreLine($event)"
                          (charge)="openPayment()" (cancelSale)="cancelSale()" (customer)="openCustomers()"
                          (hold)="openHold()" (reprint)="receiptOpen = true" [locked]="tab() !== null"
                          [drawer]="canOpenDrawer()" [drawerKey]="drawerKey()" (openDrawer)="openDrawer()" />
        </div>

        <!-- Celular: el carrito queda debajo de los productos; el total y Cobrar siempre a la mano. -->
        @if (lines().length > 0) {
          <div class="h-28 md:hidden" aria-hidden="true"></div>
          <div class="md:hidden">
            <div class="phone-bar" role="region" aria-label="Total de la venta">
              <button type="button" class="phone-bar-summary" (click)="showCart()">
                <span class="text-xs text-muted">{{ q(totals().items) }} art. · Ver venta</span>
                <span class="text-xl font-extrabold tracking-tight tabular-nums">{{ cop(totals().total) }}</span>
              </button>
              <app-button label="Cobrar" icon="pi pi-wallet" styleClass="min-h-12 px-5 font-bold" [rounded]="true"
                        (clicked)="openPayment()" />
            </div>
          </div>
        }
      }
    </div>

    <!-- Buscar por nombre (F2) -->
    <app-dialog header="Buscar producto" [(visible)]="searchOpen" [modal]="true" [style]="{ width: '40rem' }"
              [breakpoints]="{ '640px': '100vw' }" (shown)="focus('search')" (hidden)="focusScanner()">
      <form class="flex gap-2 mb-3" (ngSubmit)="runSearch()">
        <input #search appInput name="search" class="flex-1 h-11" [(ngModel)]="searchText"
               aria-label="Nombre, SKU o código" placeholder="Nombre, SKU o código" />
        <app-button type="submit" label="Buscar" styleClass="min-h-11" />
      </form>
      <ul class="max-h-96 overflow-auto divide-y">
        @for (row of searchRows(); track row.kind + row.id) {
          <li>
            @if (row.kind === 'model') {
              @let m = row;
              <button type="button" class="w-full min-h-11 text-left p-2 hover:bg-surface-alt flex justify-between gap-2"
                      (click)="openModel(m.id)">
                <span>{{ m.name }} <span class="text-xs text-brand">· elegir talla</span></span>
                <span class="text-muted whitespace-nowrap">{{ cop(m.salePrice) }}</span>
              </button>
            } @else {
              @let p = row.product;
              <button type="button" class="w-full min-h-11 text-left p-2 hover:bg-surface-alt flex justify-between gap-2"
                      (click)="pickProduct(p)">
                <span><span class="font-mono text-xs text-muted">{{ p.sku }}</span> {{ p.name }}</span>
                <span class="text-muted whitespace-nowrap">{{ p.openPrice ? 'Precio libre' : cop(p.salePrice) }}</span>
              </button>
            }
          </li>
        } @empty {
          <li class="p-2 text-sm text-muted">{{ searched() ? 'Sin resultados.' : 'Escribe y pulsa Enter.' }}</li>
        }
      </ul>
    </app-dialog>

    <!-- Precio libre (decisión 253): impresiones, anillados, servicios -->
    <app-dialog header="Precio libre" [(visible)]="openPriceOpen" [modal]="true" [style]="{ width: '24rem' }"
              [breakpoints]="{ '640px': '100vw' }" (shown)="focusOpenPrice()" (hidden)="openPriceClosed()">
      @if (openPriceItem(); as item) {
        <form class="flex flex-col gap-3" (ngSubmit)="confirmOpenPrice()">
          <p class="font-medium">{{ item.found.name }}</p>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">¿Cuánto cobras por {{ item.found.unitCode }}?</span>
            <input id="open-price" appPesos name="openPrice" autocomplete="off"
                   class="h-12 border rounded-lg px-3 text-xl text-right tabular-nums" [(ngModel)]="openPriceValue" />
          </label>
          @if (item.quantity !== 1) {
            <p class="text-sm text-muted">Cantidad: {{ q(item.quantity) }} {{ item.found.unitCode }}</p>
          }
          <div class="flex justify-end gap-2">
            <app-button label="Cancelar" [text]="true" severity="secondary" styleClass="min-h-11" (clicked)="openPriceOpen = false" />
            <app-button type="submit" label="Agregar" icon="pi pi-plus" styleClass="min-h-11"
                      [disabled]="!(openPriceValue && openPriceValue > 0)" />
          </div>
        </form>
      }
    </app-dialog>

    <!-- Talla de un modelo (fase 8d) -->
    <app-dialog [header]="variantModel()?.name ?? 'Elegir talla'" [(visible)]="variantOpen" [modal]="true"
              [style]="{ width: '40rem' }" [breakpoints]="{ '640px': '100vw' }" (hidden)="focusScanner()">
      @if (variantModel(); as m) {
        <app-variant-picker [model]="m" [stockMap]="stock()" (pick)="pickVariant($event)" />
      }
    </app-dialog>

    <!-- Presentación: unidad, canasta, caja… (decisión 402) -->
    <app-dialog [header]="presentationPending()?.product?.name ?? 'Presentación'" [(visible)]="presentationOpen"
              [modal]="true" [style]="{ width: '28rem' }" [breakpoints]="{ '640px': '100vw' }"
              (shown)="focusPresentation()" (hidden)="focusScanner()">
      @if (presentationPending(); as pending) {
        <p class="text-sm text-muted mb-3">¿Cómo lo vendes?</p>
        <div class="flex flex-col gap-2" role="group" aria-label="Presentaciones">
          @for (choice of pending.choices; track choice.unitId; let i = $index) {
            <button type="button" class="presentation-btn" [attr.data-presentation]="i"
                    (click)="pickPresentation(choice)">
              <span class="font-semibold">{{ choiceLabel(choice) }}</span>
              <span class="whitespace-nowrap">{{ cop(choice.price) }}</span>
            </button>
          }
        </div>
      }
    </app-dialog>

    <!-- Adiciones (Fase 12b-1) -->
    <app-dialog [header]="modifierPending()?.found?.name ?? 'Adiciones'" [(visible)]="modifierOpen" [modal]="true"
              [style]="{ width: '40rem' }" [breakpoints]="{ '640px': '100vw' }" (hidden)="modifiersCancelled()">
      @if (modifierPending(); as pending) {
        <app-modifier-picker [groups]="pending.groups" [basePrice]="pending.unitPrice"
                             (picked)="modifiersPicked($event)" (cancelled)="modifiersCancelled()" />
      }
    </app-dialog>

    <!-- Cliente -->
    <app-dialog header="Cliente de la venta" [(visible)]="customerOpen" [modal]="true" [style]="{ width: '36rem' }"
              [breakpoints]="{ '640px': '100vw' }" (shown)="focus('customerSearch')" (hidden)="focusScanner()">
      <form class="flex gap-2 mb-3" (ngSubmit)="runCustomerSearch()">
        <input #customerSearch appInput name="customerSearch" class="flex-1 h-11" [(ngModel)]="customerText"
               aria-label="Nombre o número de documento" placeholder="Nombre o número de documento" />
        <app-button type="submit" label="Buscar" styleClass="min-h-11" />
      </form>
      <ul class="max-h-80 overflow-auto divide-y">
        @for (c of customerResults(); track c.id) {
          <li>
            <button type="button" class="w-full min-h-11 text-left p-2 hover:bg-surface-alt" (click)="pickCustomer(c)">
              <span class="font-medium">{{ c.displayName }}</span>
              <span class="text-sm text-muted"> · {{ docShort(c.documentType) }} {{ c.formattedDocument }}</span>
              @if (c.priceListName) {
                <span class="text-xs text-brand"> · {{ c.priceListName }}</span>
              }
            </button>
          </li>
        } @empty {
          <li class="p-2 text-sm text-muted">Busca un cliente registrado.</li>
        }
      </ul>
      <div class="mt-3 flex flex-wrap justify-between items-center gap-2">
        <app-button label="Consumidor final" [text]="true" styleClass="min-h-11" (clicked)="resetCustomer()" />
        <app-button *hasPermission="'parties:manage'" label="Registrar cliente nuevo" icon="pi pi-user-plus"
                  [outlined]="true" styleClass="min-h-11" (clicked)="openNewCustomer()" />
      </div>
      <p class="text-xs text-muted mt-2">Registrar un cliente no borra lo que llevas en la venta.</p>
    </app-dialog>

    <!-- Cliente nuevo sin salir de la venta -->
    <app-new-customer-dialog [visible]="newCustomerOpen" (visibleChange)="newCustomerVisible($event)"
                             (created)="customerCreated($event)" />

    <!-- Pausar venta -->
    <app-dialog header="Pausar venta" [(visible)]="holdOpen" [modal]="true" [style]="{ width: '28rem' }"
              [breakpoints]="{ '640px': '100vw' }" (shown)="focusHoldLabel()" (hidden)="focusScanner()">
      <form class="flex flex-col gap-3" (ngSubmit)="confirmHold()">
        <p class="text-sm text-muted">
          La venta queda guardada en este equipo para que atiendas a otro cliente. La retomas desde "En espera".
        </p>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Nombre para reconocerla</span>
          <input #holdLabelInput appInput name="holdLabel" class="h-11" maxlength="60" autocomplete="off"
                 [(ngModel)]="holdLabel" />
        </label>
        <div class="flex justify-end gap-2">
          <app-button label="Volver" [text]="true" severity="secondary" styleClass="min-h-11" (clicked)="holdOpen = false" />
          <app-button type="submit" label="Pausar venta" icon="pi pi-pause" styleClass="min-h-11" />
        </div>
      </form>
    </app-dialog>

    <!-- Ventas en espera -->
    <app-dialog header="Ventas en espera" [(visible)]="heldOpen" [modal]="true" [style]="{ width: '34rem' }"
              [breakpoints]="{ '640px': '100vw' }" (hidden)="focusScanner()">
      <ul class="divide-y" aria-label="Ventas en espera">
        @for (h of held(); track h.id) {
          <li class="py-2 flex items-center gap-2">
            <div class="flex-1 min-w-0">
              <p class="font-medium truncate">{{ h.label }}</p>
              <p class="text-sm text-muted">{{ heldSummary(h) }}</p>
            </div>
            <app-button label="Retomar" icon="pi pi-play" styleClass="min-h-11" (clicked)="resumeHeld(h)" />
            <button type="button" class="icon-btn text-danger" [attr.aria-label]="'Descartar ' + h.label"
                    (click)="discardHeld(h)">
              <i class="pi pi-trash" aria-hidden="true"></i>
            </button>
          </li>
        } @empty {
          <li class="py-2 text-sm text-muted">No hay ventas en espera.</li>
        }
      </ul>
      <p class="text-xs text-muted mt-3">
        Se guardan en este equipo para tu usuario durante {{ heldDays }} días. Al retomar una venta se actualizan los
        precios. Si tienes otra venta abierta, esa queda en espera.
      </p>
    </app-dialog>

    <!-- Cobro (F4) -->
    <app-dialog header="Cobrar" [(visible)]="payOpen" [modal]="true" [style]="{ width: '40rem' }"
              [closable]="!saving()" [closeOnEscape]="!saving()"
              [breakpoints]="{ '640px': '100vw' }" (shown)="focusPayment()" (hidden)="focusScanner()">
      <p class="text-center text-sm text-muted">Total a cobrar</p>
      <p class="text-5xl font-extrabold tracking-tight text-center tabular-nums" [class.mb-4]="!tip()">{{ cop(due()) }}</p>
      @if (tip() > 0) {
        <p class="text-center text-sm text-muted mb-4">Cuenta {{ cop(totals().total) }} + propina {{ cop(tip()) }}</p>
      }

      <!-- Cobro de una mesa (Fase 12b-5): propina voluntaria y partes iguales. -->
      @if (tab()) {
        <fieldset class="rounded-2xl border border-line p-3 mb-4">
          <legend class="px-1 text-sm font-semibold">Propina voluntaria</legend>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Propina">
            @if (tipPercent() > 0) {
              <button type="button" class="tool-btn" role="radio" [attr.aria-checked]="tipChoice() === 'suggested'"
                      (click)="setTip('suggested')">Sí, {{ tipPercent() }} % ({{ cop(suggested()) }})</button>
            }
            <button type="button" class="tool-btn" role="radio" [attr.aria-checked]="tipChoice() === 'custom'"
                    (click)="setTip('custom')">Otro valor</button>
            <button type="button" class="tool-btn" role="radio" [attr.aria-checked]="tipChoice() === 'none'"
                    (click)="setTip('none')">Sin propina</button>
          </div>
          @if (tipChoice() === 'custom') {
            <label class="flex items-center gap-2 mt-2 text-sm">
              <span>Valor</span>
              <input appPesos class="h-11 w-36 border rounded-lg px-3 text-lg text-right tabular-nums" [ngModel]="customTip()"
                     (ngModelChange)="customTip.set($event); refreshDue()" aria-label="Valor de la propina" />
            </label>
          }
          @if (tip() > 0 && tipMethods().length > 1) {
            <div class="flex flex-wrap items-center gap-2 mt-2 text-sm" role="radiogroup" aria-label="Con qué se paga la propina">
              <span>Se paga con</span>
              @for (m of tipMethods(); track m.id) {
                <button type="button" class="tool-btn" role="radio" [attr.aria-checked]="tipMethodId() === m.id"
                        (click)="tipMethod.set(m.id)">{{ methodLabel(m.code, m.name) }}</button>
              }
            </div>
          }
          <p class="text-xs text-muted mt-2">Es del equipo: va aparte de la venta y no lleva impuestos. Pregúntale al cliente.</p>
        </fieldset>
        <div class="flex flex-wrap items-center gap-2 mb-4 text-sm">
          <label class="flex items-center gap-2">
            <span class="font-semibold">Dividir en partes iguales</span>
            <input type="number" min="1" max="20" class="h-11 w-20 border rounded-lg px-2 text-center" [ngModel]="splitParts()"
                   (ngModelChange)="splitParts.set(clampParts($event))" aria-label="Entre cuántas personas" />
          </label>
          @if (splitParts() > 1) {
            <span>Cada persona paga <strong class="tabular-nums">{{ cop(parts()[0]) }}</strong>{{ parts()[0] !== parts()[parts().length - 1] ? ' (la última ' + cop(parts()[parts().length - 1]) + ')' : '' }}</span>
          }
        </div>
      }

      <!-- Medicamentos bajo fórmula (Fase 13-4): confirmar la fórmula y, en antibióticos, sus datos. -->
      @if (dispensing().length > 0) {
        <fieldset class="rounded-2xl border border-line p-3 mb-4 flex flex-col gap-2">
          <legend class="px-1 text-sm font-semibold">Fórmula médica</legend>
          <p class="text-xs text-muted">Bajo fórmula: {{ dispensingNames() }}. No cambies el medicamento ni la cantidad
            de la fórmula.</p>
          @if (canDispense()) {
            <label class="flex items-start gap-2 text-sm min-h-8">
              <input type="checkbox" class="mt-1" [ngModel]="rx.seen" (ngModelChange)="rx.seen = $event; rxRevision.set(rxRevision() + 1)" />
              <span>Vi la fórmula médica y entrego lo que dice.</span>
            </label>
            @if (rxDetails()) {
              <div class="grid gap-2 sm:grid-cols-2">
                <label class="flex flex-col gap-1 text-xs font-medium">Quién la firmó
                  <input appInput maxlength="160" [(ngModel)]="rx.prescriberName" (ngModelChange)="rxRevision.set(rxRevision() + 1)" placeholder="Dra. Marta Gómez" /></label>
                <label class="flex flex-col gap-1 text-xs font-medium">Registro médico (opcional)
                  <input appInput maxlength="40" [(ngModel)]="rx.prescriberLicense" /></label>
                <label class="flex flex-col gap-1 text-xs font-medium">Fecha de la fórmula
                  <input type="date" class="border rounded-lg px-2 py-2" [max]="todayIso" [(ngModel)]="rx.prescriptionDate"
                         (ngModelChange)="rxRevision.set(rxRevision() + 1)" /></label>
                <label class="flex flex-col gap-1 text-xs font-medium">Documento del paciente
                  <input appInput maxlength="20" [(ngModel)]="rx.patientDocument" (ngModelChange)="rxRevision.set(rxRevision() + 1)" /></label>
                <label class="flex flex-col gap-1 text-xs font-medium sm:col-span-2">Nombre del paciente
                  <input appInput maxlength="160" [(ngModel)]="rx.patientName" (ngModelChange)="rxRevision.set(rxRevision() + 1)" /></label>
              </div>
              <p class="text-xs text-muted">Antibiótico o control especial: estos datos quedan en el libro de dispensación.</p>
            }
          }
          @if (rxProblem(); as problem) {
            <p class="text-sm text-warning" role="status">{{ problem }}</p>
          }
        </fieldset>
      }

      @if (!tab()) {
        <!-- Retención del cliente (decisión 322): lo retenido no se recibe, se resta de lo que se cobra. -->
        <app-withholding-box class="block mb-3" [customerId]="withholdingCustomer()" [bases]="withholdingBases()"
                             [result]="withheld()" (resultChange)="onWithheld($event)" />
        @if (withheld().total > 0) {
          <p class="text-sm -mt-1 mb-3">Retiene {{ cop(withheld().total) }}: el cliente paga {{ cop(due()) }}.</p>
        }
      }
      <div class="flex items-center justify-between gap-2 mb-2">
        <p id="pay-methods" class="text-sm font-medium">{{ mixed ? 'Agregar otro medio' : 'Medio de pago' }}</p>
        @if (payMethods().length > 1) {
          <button type="button" class="tool-btn" [attr.aria-pressed]="mixed" (click)="setMixed(!mixed)">
            <i class="pi pi-clone" aria-hidden="true"></i>Pago mixto
          </button>
        }
      </div>
      <div class="grid grid-cols-3 gap-2 mb-4" role="group" aria-labelledby="pay-methods">
        @for (m of payMethods(); track m.id) {
          <button type="button" class="method-btn" [attr.aria-pressed]="mixed ? null : selectedMethod() === m.id"
                  (click)="chooseMethod(m)">
            <i [class]="methodIcon(m.code) + ' text-2xl'" aria-hidden="true"></i>
            <span>{{ mixed ? '+ ' : '' }}{{ methodLabel(m.code, m.name) }}</span>
            @if (m.code === creditCode && customerCredit(); as credit) {
              <span class="text-xs text-muted">Disponible {{ cop(credit.available) }}</span>
            }
          </button>
        }
      </div>
      @if (customerCredit(); as credit) {
        @if (credit.balance > 0) {
          <p class="text-sm text-muted -mt-2 mb-3">{{ customer().name }} debe {{ cop(credit.balance) }} de fiado.</p>
        }
      }

      @let missingRefs = missingReferences();
      @for (p of payments; track $index; let i = $index) {
        <div class="flex flex-wrap gap-2 items-center mb-2">
          <label [for]="'pay-' + i" class="w-32 text-sm font-medium flex items-center gap-2">
            <i [class]="methodIcon(methodCode(p.methodId))" aria-hidden="true"></i>{{ methodShortName(p.methodId) }}
          </label>
          <input appPesos
                 class="h-12 w-40 border rounded-lg px-3 text-xl text-right tabular-nums"
                 [id]="'pay-' + i" [(ngModel)]="p.amount" (keydown)="trackAmountTyping($event, p)"
                 (keydown.enter)="confirmFromAmount(p)" />
          @if (!p.affectsCash && methodCode(p.methodId) !== creditCode) {
            <input appInput class="flex-1 min-w-32 h-12" [(ngModel)]="p.reference" maxlength="60"
                   [attr.aria-label]="'Referencia del pago con ' + methodShortName(p.methodId)"
                   [attr.aria-invalid]="missingRefs.includes(i)"
                   [placeholder]="requiresReference(p.methodId) ? 'Referencia (obligatoria)' : 'Referencia (opcional)'"
                   (keydown.enter)="confirmPayment()" />
          } @else {
            <span class="flex-1"></span>
          }
          @if (payments.length > 1) {
            <button type="button" class="icon-btn text-danger" [attr.aria-label]="'Quitar pago con ' + methodShortName(p.methodId)"
                    (click)="removePayment(i)">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          }
        </div>
      }

      @if (cashIndex() >= 0 && suggestions().length > 0) {
        <p class="text-sm text-muted mt-3 mb-1">Billetes recibidos</p>
        <div class="flex flex-wrap gap-2 mb-4">
          @for (bill of suggestions(); track bill) {
            <button type="button" class="bill-btn" (click)="setCash(bill)">{{ cop(bill) }}</button>
          }
        </div>
      }

      @let sum = paymentSummary();
      <div class="grid grid-cols-2 gap-2 mt-2" aria-live="polite">
        <div class="rounded-2xl bg-surface-alt p-3">
          <p class="text-sm text-muted">Recibido</p>
          <p class="text-2xl font-semibold tabular-nums">{{ cop(sum.paid) }}</p>
        </div>
        @if (sum.missing > 0) {
          <div class="rounded-2xl bg-danger-soft text-danger-soft-fg p-3 text-right">
            <p class="text-sm font-medium">Falta</p>
            <p class="text-3xl font-bold tabular-nums">{{ cop(sum.missing) }}</p>
          </div>
        } @else {
          <div class="rounded-2xl bg-success-soft text-success-soft-fg p-3 text-right">
            <p class="text-sm font-medium">Cambio</p>
            <p class="text-4xl font-bold tabular-nums">{{ cop(sum.change) }}</p>
          </div>
        }
      </div>
      @if (sum.nonCashExceeds) {
        <p class="text-danger text-sm mt-2" role="alert">
          Tarjeta, transferencia o fiado no pueden superar el total: el cambio solo se da en efectivo.
        </p>
      }
      @if (creditProblem(); as problem) {
        <p class="text-danger text-sm mt-2" role="alert">{{ problem }}</p>
      }
      @if (missingRefs.length > 0) {
        <p class="text-danger text-sm mt-2" role="alert">Escribe la referencia del pago con {{ methodShortName(payments[missingRefs[0]].methodId) }}.</p>
      }
      @if (offline()) {
        <p class="mt-2 rounded-lg bg-warning-soft text-warning-soft-fg text-sm p-2" role="alert">
          Sin conexión: la venta se guarda en este equipo con un número provisional y se envía sola cuando vuelva el
          internet. Sin conexión no se fía, no se aplica retención y se vende a Consumidor final.
        </p>
      }
      <ng-template #footer>
        @if (showTicketSwitch()) {
          <label class="ticket-switch mr-auto flex items-center gap-2 text-sm min-h-11 cursor-pointer select-none">
            <input type="checkbox" class="size-5" [ngModel]="autoTicket()" (ngModelChange)="setAutoTicket($event)"
                   aria-describedby="ticket-switch-hint" />
            <span><span class="font-medium">Tiquete al cobrar</span>
              <span id="ticket-switch-hint" class="block text-xs text-muted">{{ autoTicket() ? 'Sale solo en la impresora' : 'Solo si tocas Imprimir' }}</span>
            </span>
          </label>
        }
        <app-button label="Volver" [text]="true" severity="secondary" styleClass="min-h-11" [disabled]="saving()"
                  (clicked)="payOpen = false" />
        <app-button label="Registrar venta (Enter)" icon="pi pi-check" size="large" styleClass="min-h-12"
                  [disabled]="!canConfirm()" [loading]="saving()" (clicked)="confirmPayment()" />
      </ng-template>
    </app-dialog>

    <!-- Venta registrada -->
    <app-dialog [header]="lastSale() ? 'Venta ' + lastSale()!.documentNumber : 'Tiquete'" [(visible)]="receiptOpen"
              [modal]="true" [style]="{ width: '30rem' }" [breakpoints]="{ '640px': '100vw' }"
              (shown)="focusNewSale()" (hidden)="receiptClosed()">
      @if (lastSale(); as sale) {
        <div class="flex flex-col items-center gap-2 text-center">
          <span class="size-16 rounded-full bg-success-soft text-success-soft-fg inline-flex items-center justify-center">
            <i class="pi pi-check text-3xl" aria-hidden="true"></i>
          </span>
          <p class="text-lg font-semibold" role="status">Venta registrada</p>
          <p class="text-muted">Total {{ cop(grandTotal(sale)) }} · {{ sale.customerName }}</p>
          @if (sale.together && sale.together.length > 1) {
            <p class="text-sm text-muted">Se registró en {{ sale.together.length }} cajas: {{ splitText(sale) }}</p>
          }
          @if (grandChange(sale) > 0) {
            <p class="text-3xl font-bold rounded-xl bg-success-soft text-success-soft-fg px-4 py-2 tabular-nums">Cambio: {{ cop(grandChange(sale)) }}</p>
          }
        </div>
        <details class="mt-4">
          <summary class="min-h-11 flex items-center cursor-pointer text-sm text-brand">Ver tiquete</summary>
          <div class="flex justify-center bg-surface-alt p-3 max-h-[50vh] overflow-auto">
            <app-receipt [sale]="sale" [width]="width()" [logo]="brandLogo()" [delivery]="lastDelivery()" />
          </div>
        </details>
      }
      <ng-template #footer>
        <div class="w-full flex flex-wrap items-center gap-2">
          <app-button label="Imprimir tiquete" icon="pi pi-print" severity="secondary" [outlined]="true" styleClass="min-h-11"
                    (clicked)="print()" />
          @if (lastSale(); as sale) {
            <app-receipt-send [sale]="sale" [logo]="brandLogo()" />
          }
          <span class="flex-1"></span>
          <app-button id="new-sale" label="Nueva venta (Enter)" icon="pi pi-plus" styleClass="min-h-11"
                    (clicked)="receiptOpen = false" />
        </div>
      </ng-template>
    </app-dialog>

    <!-- Atajos (?) -->
    <app-dialog header="Atajos de teclado" [(visible)]="helpOpen" [modal]="true" [style]="{ width: '30rem' }"
              [breakpoints]="{ '640px': '100vw' }" (hidden)="focusScanner()">
      <dl class="divide-y">
        @for (s of shortcuts(); track s.keys) {
          <div class="py-2 flex items-start gap-3">
            <dt class="w-24 shrink-0"><kbd class="px-2 py-0.5 rounded border bg-surface-alt font-mono text-sm">{{ s.keys }}</kbd></dt>
            <dd class="text-sm">{{ s.action }}</dd>
          </div>
        }
      </dl>
      <p class="text-sm text-muted mt-3">En tablet o celular, toca los productos de la lista o usa "Buscar producto";
        tocar una línea del carrito permite cambiar la cantidad o el descuento. "Pausar venta" la guarda para atender
        a otro cliente.</p>
      @if (session()) {
        <app-button label="Ver recorrido guiado" icon="pi pi-directions" [outlined]="true" styleClass="min-h-11 mt-4"
                  (clicked)="replayTour()" />
      }
    </app-dialog>

    @if (lastSale(); as sale) {
      <app-receipt class="receipt-print-root" [sale]="sale" [width]="width()" [logo]="brandLogo()"
                   [delivery]="lastDelivery()" />
    }
  `,
  styles: `
    /* Los estilos de PrimeNG (sin capa) ganan a las utilidades de Tailwind: el espacio del icono va aquí. */
    .scanner-input {
      padding-left: 2.75rem;
      font-size: 1.125rem;
      border-radius: 1rem;
    }
    /* Identidad parte 3 (decisión 265): el lector va en su propia baldosa, como las del inicio. */
    .tab-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      padding: 0.5rem 0.75rem;
      border-radius: 1.25rem;
      background: var(--brand-soft);
      color: var(--brand-soft-text);
    }
    .scan-tile {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem;
      border-radius: 1.25rem;
      background: var(--surface);
      border: 1px solid var(--surface-border);
      box-shadow: var(--elevation-card);
    }
    .tool-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.375rem;
      min-height: 3.5rem;
      min-width: 3.5rem;
      padding: 0 1rem;
      border-radius: 1rem;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      font-size: 0.875rem;
      font-weight: 500;
      white-space: nowrap;
    }
    .tool-btn[aria-pressed='true'],
    .method-btn[aria-pressed='true'] {
      border-color: var(--brand);
      background: var(--brand-soft);
      color: var(--brand-soft-text);
    }
    .method-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.375rem;
      min-height: 5rem;
      padding: 0.5rem;
      border-radius: 1.25rem;
      border: 2px solid var(--surface-border);
      background: var(--surface);
      font-weight: 600;
    }
    .bill-btn {
      min-height: 3rem;
      padding: 0 1rem;
      border-radius: 1rem;
      border: 1px solid var(--surface-border);
      background: var(--surface-alt);
      font-size: 1.125rem;
      font-weight: 600;
    }
    .icon-btn {
      width: 2.75rem;
      height: 2.75rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 0.5rem;
    }
    .tool-btn:hover,
    .method-btn:hover,
    .bill-btn:hover,
    .phone-search:hover {
      border-color: var(--brand);
    }
    /* Celular: parece un campo de búsqueda y abre la búsqueda por nombre. */
    .presentation-btn {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.25rem;
      padding: 0.5rem 1rem;
      border-radius: 0.75rem;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      text-align: left;
    }
    .presentation-btn:hover,
    .presentation-btn:focus-visible {
      border-color: var(--brand);
    }
    .phone-search {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      width: 100%;
      min-height: 3.5rem;
      padding: 0 1rem;
      border-radius: 1.25rem;
      border: 2px solid var(--brand);
      background: var(--surface);
      color: var(--text-muted);
      font-size: 1rem;
      text-align: left;
    }
    .phone-search .pi {
      color: var(--brand);
      font-size: 1.125rem;
    }
    .held-count {
      min-width: 1.5rem;
      height: 1.5rem;
      padding: 0 0.375rem;
      border-radius: 9999px;
      background: var(--brand);
      color: var(--brand-contrast);
      font-size: 0.75rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    /* Celular: total y Cobrar fijos abajo (el carrito queda debajo de los productos). */
    /* Flota en baldosa sobre el borde inferior, como el dock del resto de la app. */
    .phone-bar {
      position: fixed;
      left: 0.75rem;
      right: 0.75rem;
      bottom: calc(0.75rem + env(safe-area-inset-bottom));
      z-index: 20;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.5rem 0.5rem 1rem;
      border-radius: 1.5rem;
      background: var(--surface);
      border: 1px solid var(--surface-border);
      box-shadow: var(--elevation-overlay);
    }
    .phone-bar-summary {
      flex: 1;
      min-width: 0;
      min-height: 3rem;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      text-align: left;
    }
  `,
})
export class PosComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  /** Logo para el tiquete (fase 8c). */
  protected readonly brandLogo = inject(BrandingService).logo;
  protected readonly auth = inject(AuthService);
  private readonly pharmacy = inject(PharmacyApi);
  /** Líneas del carrito que se venden con fórmula (Fase 13-4); se consultan al abrir el cobro. */
  protected readonly dispensing = signal<DispensingInfo[]>([]);
  protected rx: DispensationDraft = emptyDispensation();
  protected readonly rxRevision = signal(0);
  protected readonly todayIso = isoDay(new Date());
  protected readonly canDispense = computed(() => this.auth.hasPermission('pharmacy:dispense'));
  protected readonly rxDetails = computed(() => needsDetails(this.dispensing()));
  protected readonly rxProblem = computed(() => (this.rxRevision(),
    dispensationProblem(this.dispensing(), this.rx, this.canDispense(), this.todayIso)));
  private readonly cash = inject(CashApi);
  private readonly sales = inject(SalesApi);
  private readonly catalog = inject(CatalogApi);
  private readonly organization = inject(OrganizationApi);
  private readonly modifiersApi = inject(ModifiersApi);
  private readonly dining = inject(DiningApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  /** Cuenta de mesa que se está cobrando (Fase 12b-2, /pos?cuenta=…); null en una venta normal. */
  protected readonly tab = signal<Tab | null>(null);
  /** XASKA Impresora (decisión 286): tiquete directo en la térmica y el cajón. */
  private readonly printer = inject(PrintAgentService);
  private readonly drawerService = inject(CashDrawerService);
  /**
   * Con XASKA Impresora en este equipo y el permiso. Decisión 352: también si el equipo ya lo usa aunque aún no haya
   * respondido (al abrir sin internet o mientras se busca); al tocarlo se vuelve a buscar.
   */
  protected readonly canOpenDrawer = computed(() => (this.printer.ready() || this.printer.prefs().enabled)
    && this.auth.hasPermission('cash:drawer'));
  /** Tecla del cajón de este equipo (decisión 342); '' si no tiene o no puede abrirlo. */
  protected readonly drawerKey = computed(() => (this.canOpenDrawer() ? this.printer.prefs().drawerKey : ''));
  /**
   * "Tiquete al cobrar" en el cobro (decisión 292): con XASKA Impresora en este equipo, a la vista para prenderlo o
   * apagarlo sin ir a Ajustes (una tienda que vende un dulce no necesita tiquete en cada venta). Se recuerda en el
   * equipo; es la misma preferencia de Ajustes → Impresora de este equipo.
   */
  protected readonly showTicketSwitch = computed(() => this.directPrint() && this.printer.prefs().enabled);
  protected readonly autoTicket = computed(() => this.printer.prefs().autoPrint);
  protected setAutoTicket(on: boolean): void {
    this.printer.update({ autoPrint: on });
  }
  /** Impresión directa incluida en el plan (decisión 288). */
  private directPrint(): boolean {
    return this.auth.hasPermission('plan:direct-print');
  }
  /** La caja de la zona de la mesa, si no es esta (decisión 285: la venta queda en esa caja). */
  protected readonly otherRegister = computed(() => {
    const cr = this.tab()?.chargeRegister;
    return cr && cr.id !== this.session()?.cashRegisterId ? cr : null;
  });
  /** Cobro por productos (Fase 12b-5): las líneas y cantidades de esta parte; null = todo lo pendiente. */
  protected readonly tabParts = signal<ChargePart[] | null>(null);
  protected readonly tipChoice = signal<TipChoice>('none');
  protected readonly customTip = signal<number | null>(null);
  protected readonly tipMethod = signal<string | null>(null);
  protected readonly splitParts = signal(1);
  protected readonly tipPercent = computed(() => this.config()?.tipPercent ?? 0);
  protected readonly suggested = computed(() => suggestedTip(this.totals().base, this.tipPercent()));
  /** Propina de este cobro (solo al cobrar una mesa). */
  protected readonly tip = computed(() => (this.tab()
    ? tipAmount(this.tipChoice(), this.totals().base, this.tipPercent(), this.customTip()) : 0));
  /** Lo que se recibe: la cuenta más la propina. */
  /** Lo que se recibe: la cuenta más la propina, menos lo que retuvo el cliente (decisión 322). */
  protected readonly due = computed(() => this.totals().total + this.tip() - this.withheld().total);
  protected readonly withheld = signal<WithholdingResult>(NO_WITHHOLDING);
  private readonly withholdingBox = viewChild(WithholdingBoxComponent);
  private withholdingMethodId: string | null = null;
  /** Base e IVA de la venta, para las retenciones. */
  protected readonly withholdingBases = computed<TaxBases>(() => ({ base: this.totals().base, iva: this.totals().tax }),
    { equal: (x, y) => x.base === y.base && x.iva === y.iva });
  /** El cliente de la venta para las retenciones (nadie si es consumidor final). */
  protected readonly withholdingCustomer = computed(() => {
    const id = this.customer().id;
    return id && id !== this.config()?.finalConsumerId ? id : null;
  });
  protected readonly parts = computed(() => equalParts(this.due(), this.splitParts()));
  /** Cambia cuando cambian los pagos (no son una señal) para recalcular con qué se paga la propina. */
  private readonly paymentsRevision = signal(0);
  protected readonly tipMethods = computed(() => {
    this.paymentsRevision();
    const used = new Set(this.payments.map((p) => p.methodId));
    return this.payMethods().filter((m) => used.has(m.id) && m.code !== CREDIT_METHOD_CODE);
  });
  /** El medio elegido si se está usando; si no, el primero de los pagos. */
  protected readonly tipMethodId = computed(() => {
    const options = this.tipMethods();
    const chosen = this.tipMethod();
    return options.find((m) => m.id === chosen)?.id ?? options[0]?.id ?? null;
  });
  /** Adiciones (Fase 12b-1): grupos por producto; null sin el módulo o mientras carga. */
  protected readonly modifierCatalog = signal<PosModifierCatalog | null>(null);
  /** Producto esperando que se elijan sus adiciones. */
  protected readonly modifierPending = signal<{ found: ProductLookup; quantity: number; unitPrice: number;
    groups: PosModifierGroup[] } | null>(null);
  protected modifierOpen = false;
  private readonly inventory = inject(InventoryApi);
  private readonly parties = inject(PartiesApi);
  private readonly credit = inject(CreditApi);
  private readonly messages = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly online = inject(OnlineService).online;
  private readonly offlineCatalog = inject(OfflineCatalogService);
  private readonly offlineSales = inject(OfflineSalesService);
  /** Sin conexión de verdad (decisión 332): sin red o el servidor sin responder. */
  protected readonly offline = this.offlineSales.offline;
  private readonly tours = inject(TourService);
  private tourTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly scanner = viewChild<ElementRef<HTMLInputElement>>('scanner');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly customerSearch = viewChild<ElementRef<HTMLInputElement>>('customerSearch');
  private readonly holdLabelInput = viewChild<ElementRef<HTMLInputElement>>('holdLabelInput');
  private readonly cart = viewChild(CartPanelComponent);
  private readonly grid = viewChild(ProductGridComponent);
  private readonly newCustomer = viewChild(NewCustomerDialogComponent);

  protected readonly cop = formatCop;
  protected readonly q = formatQuantity;
  protected readonly heldDays = HELD_TTL_DAYS;
  protected readonly docShort = documentShortLabel;
  protected readonly methodIcon = methodIcon;
  protected readonly methodLabel = methodLabel;
  protected readonly creditCode = CREDIT_METHOD_CODE;
  protected readonly shortcuts = computed(() => {
    const key = this.drawerKey();
    return key ? [...POS_SHORTCUTS.slice(0, 2), { keys: key, action: 'Abrir el cajón monedero' }, ...POS_SHORTCUTS.slice(2)]
      : POS_SHORTCUTS;
  });
  /** Tablet o teléfono: el campo de código no abre el teclado en pantalla salvo que se pida (el lector no lo usa). */
  protected readonly coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  protected readonly keyboard = signal(!this.coarsePointer);

  protected readonly config = signal<PosConfig | null>(null);
  /** {@code undefined} mientras carga; {@code null} sin caja abierta. */
  protected readonly session = signal<CashSession | null | undefined>(undefined);
  /** Categorías que vende la sucursal de la caja, con sus subcategorías; null = todo el catálogo (decisión 378). */
  protected readonly saleCategories = signal<string[] | null>(null);
  private readonly saleCategorySet = computed(() => {
    const ids = this.saleCategories();
    return ids === null ? null : new Set(ids);
  });
  protected readonly sessionError = signal(false);
  /** Búsquedas de códigos en curso: F4 espera a que terminen (si no, el último producto llega con el cobro abierto). */
  private pendingLookups = 0;
  private payWhenReady = false;
  /** Ritmo de tecleo en el monto del cobro, para reconocer una lectura del lector (QA UI-2). */
  private amountTyping = { start: 0, last: 0, count: 0, before: null as number | null };
  protected readonly methods = signal<PaymentMethod[]>([]);
  /** Cuenta de fiado del cliente de la venta (decisión 255); null = Consumidor final, sin permiso o sin datos. */
  protected readonly customerCredit = signal<CreditAccount | null>(null);
  /** "Fiado" solo aparece si el cliente tiene cupo. */
  protected readonly payMethods = computed(() => {
    const credit = this.customerCredit();
    const canCredit = credit !== null && credit.creditLimit > 0;
    // "Anticipo" solo lo usa la entrega de pedidos (decisión 258).
    return this.methods().filter((m) => m.code !== DEPOSIT_METHOD_CODE && (m.code !== CREDIT_METHOD_CODE || canCredit));
  });
  protected readonly lines = signal<CartLine[]>([]);
  protected readonly customer = signal<CustomerChoice>({ id: '', name: 'Consumidor final', document: '222222222222', priceListId: null });
  /** Resultados de F2: productos y modelos con tallas (una fila por modelo, fase 8d). */
  protected readonly searchRows = signal<SearchRow[]>([]);
  protected readonly variantModel = signal<ProductModel | null>(null);
  protected readonly searched = signal(false);
  protected readonly customerResults = signal<Party[]>([]);
  protected readonly saving = signal(false);
  protected readonly lastSale = signal<Sale | null>(null);
  /** Datos del domicilio de la cuenta que se acaba de cobrar, para el tiquete (pedido de Daniel, 14 dic 2026). */
  protected readonly lastDelivery = signal<string[]>([]);
  protected readonly width = signal<ReceiptWidth>(loadReceiptWidth());
  protected readonly favorites = signal<string[]>(loadFavorites(this.auth.tenantId()));
  /** Ventas pausadas de este usuario en este equipo. */
  readonly held = signal<HeldSale[]>(loadHeld(this.auth.tenantId(), this.auth.user()?.id ?? null));
  /** Existencia por producto en la sucursal de la caja (solo con inventory:read). */
  protected readonly stock = signal<ReadonlyMap<string, number>>(new Map());
  /** Unidades que admiten decimales: solo ahí se ofrece "vender por valor" (fase 8e). */
  protected readonly decimalUnits = signal<ReadonlySet<string>>(new Set());
  /** Todos los medios de pago (también Retención), para recordarlos en el equipo de la caja (decisión 333). */
  private readonly allMethods = signal<PaymentMethod[]>([]);

  /**
   * Decisión 333: con la caja abierta y conexión, este equipo recuerda lo necesario para abrir Vender sin internet
   * (quién vende, la caja, los ajustes y los medios de pago; sin token ni contraseña). Vale 24 horas.
   */
  private readonly rememberForOffline = effect(() => {
    const session = this.session();
    const config = this.config();
    const methods = this.allMethods();
    const identity = this.auth.identity?.();
    const tenant = this.auth.currentTenant?.();
    if (!session || !config || methods.length === 0 || !identity || !tenant || this.offline()) {
      return;
    }
    saveOfflineBoot({
      savedAt: Date.now(), user: identity.user, claims: identity.claims, tenant, session, config, methods,
      decimalUnitIds: [...this.decimalUnits()], saleCategoryIds: this.saleCategories(),
    });
  });

  /** Lo que este equipo recuerda de la caja de este usuario en este negocio, si vale (decisión 333). */
  private myBoot(): ReturnType<typeof readOfflineBoot> {
    const boot = readOfflineBoot();
    return boot && boot.user.id === this.auth.user()?.id && boot.claims.tid === this.auth.tenantId?.() ? boot : null;
  }

  private applyMethods(methods: PaymentMethod[]): void {
    this.allMethods.set(methods);
    this.withholdingMethodId = methods.find((m) => m.code === WITHHOLDING_METHOD_CODE)?.id ?? null;
    this.methods.set(methods.filter((m) => m.code !== WITHHOLDING_METHOD_CODE));
  }

  protected readonly totals = computed(() => cartTotals(this.lines(), this.config()?.pricesIncludeTax ?? true));
  protected readonly shortages = computed(() => stockShortages(this.lines(), this.stock()));
  /** Descuento máximo por línea: con sales:discount, 100 %; si no, el límite del negocio. */
  protected readonly maxDiscount = computed(() =>
    this.auth.hasPermission('sales:discount') ? 100 : Number(this.config()?.maxDiscountPercent ?? 0),
  );
  protected readonly suggestions = computed(() => cashSuggestions(this.due()));
  private readonly methodsById = computed(() => new Map(this.methods().map((m) => [m.id, m])));

  protected code = '';
  /** Lo escrito en el campo cuando parece un nombre: la cuadrícula muestra lo que coincide (decisión 384). */
  protected readonly typed = signal('');
  protected searchText = '';
  protected customerText = '';
  protected searchOpen = false;
  protected variantOpen = false;
  protected presentationOpen = false;
  protected readonly presentationPending = signal<{ product: Product; choices: PresentationChoice[] } | null>(null);
  protected readonly choiceLabel = choiceLabel;
  protected customerOpen = false;
  protected payOpen = false;
  protected receiptOpen = false;
  /** El tiquete abierto es del cobro de una cuenta: al cerrarlo se vuelve a las mesas. */
  private backToTables = false;
  private returnTabId: string | null = null;
  protected helpOpen = false;
  holdOpen = false;
  heldOpen = false;
  newCustomerOpen = false;
  holdLabel = '';
  /** Precio libre: el producto que espera su precio y lo que se va escribiendo. */
  readonly openPriceItem = signal<{ found: ProductLookup; quantity: number } | null>(null);
  openPriceOpen = false;
  openPriceValue: number | null = null;
  /** Pago mixto: los botones de medio de pago agregan una fila en lugar de cambiar el medio. */
  protected mixed = false;
  protected payments: PaymentDraft[] = [];
  /** Se conserva entre reintentos del mismo cobro: un reenvío no crea otra venta. */
  private idempotencyKey: string | null = null;

  ngOnInit(): void {
    // Con XASKA Impresora en este equipo (decisión 286): saber ya si está, para el botón "Abrir cajón".
    if (this.directPrint()) {
      void this.printer.ensure();
    }
    this.sales.config().subscribe((config) => {
      this.config.set(config);
      this.customer.update((c) => (c.id ? c : { ...c, id: config.finalConsumerId }));
    });
    // Decisión 333: lo que recuerda este equipo sirve mientras responde el servidor (o si no responde).
    const boot = this.myBoot();
    if (boot) {
      this.config.update((c) => c ?? boot.config);
      this.customer.update((c) => (c.id ? c : { ...c, id: boot.config.finalConsumerId }));
      this.applyMethods(boot.methods);
      this.decimalUnits.set(new Set(boot.decimalUnitIds));
    }
    this.loadSession();
    // Decisión 332: la copia del catálogo y las ventas sin conexión que hayan quedado en este equipo.
    void this.offlineSales.prepare();
    void this.offlineCatalog.prepare(this.online());
    this.cash.allPaymentMethods().subscribe((methods) => this.applyMethods(methods));
    this.catalog.units().subscribe((units) =>
      this.decimalUnits.set(new Set(units.filter((u) => u.allowsDecimals).map((u) => u.id))));
    if (this.auth.hasPermission('module:modifiers')) {
      this.modifiersApi.pos().subscribe({ next: (c) => this.modifierCatalog.set(c), error: () => undefined });
    }
  }

  /**
   * Caja abierta del usuario. Un error (sin conexión, servidor reiniciando) no es "sin caja": antes mostraba "Abrir
   * caja", el servidor la rechazaba porque ya estaba abierta y el cajero quedaba atascado (QA UI-5).
   */
  loadSession(): void {
    this.sessionError.set(false);
    // Revisión del 23 nov: Vender quedaba en blanco mientras respondía el servidor. En el equipo donde este usuario
    // tiene la caja abierta (decisión 333) se muestra ya con la caja que recuerda; la respuesta del servidor la
    // confirma o la cambia (por ejemplo, si la cerraron en otro equipo).
    const remembered = this.myBoot();
    this.session.set(remembered?.session ?? undefined);
    if (remembered) {
      this.saleCategories.set(remembered.saleCategoryIds ?? null);
    }
    this.cash.current().subscribe({
      next: (session) => {
        this.session.set(session);
        if (session) {
          this.loadStock(session.branchId);
          this.loadSaleCategories(session.branchId);
          this.loadTabFromUrl();
          this.focusScanner();
          this.offerTour();
        } else {
          // Sin caja abierta: este equipo ya no abre Vender sin internet (decisión 333).
          clearOfflineBoot();
        }
      },
      error: (error: unknown) => {
        // Sin conexión (decisión 333): se sigue con la caja que recuerda este equipo.
        const boot = isNetworkError(error) ? this.myBoot() : null;
        if (boot) {
          this.offlineSales.noteNetworkError();
          this.session.set(boot.session);
          this.saleCategories.set(boot.saleCategoryIds ?? null);
          this.focusScanner();
          return;
        }
        this.sessionError.set(true);
      },
    });
  }

  /** Carrito con productos: salir de "Vender" o cerrar la pestaña lo perdería (QA UI-7). Una cuenta no se pierde. */
  hasUnsavedChanges(): boolean {
    return this.lines().length > 0 && this.tab() === null;
  }

  // ---------------------------------------------------------------- cobro de una cuenta (Fase 12b-2)

  /** /pos?cuenta=… : trae los productos de la cuenta abierta con el precio vigente para cobrarla completa. */
  private loadTabFromUrl(): void {
    const id = this.route.snapshot.queryParamMap.get('cuenta');
    if (!id || this.tab()?.id === id) {
      return;
    }
    if (this.lines().length > 0) {
      this.messages.add({ severity: 'warn', summary: 'Tienes una venta en curso', detail: 'Cóbrala o páusala antes de cobrar la cuenta.' });
      return;
    }
    this.dining.tab(id).subscribe({
      next: (t) => {
        if (t.status !== 'OPEN') {
          this.messages.add({ severity: 'info', summary: 'Esta cuenta ya no está abierta' });
          void this.router.navigate(['/pos'], { replaceUrl: true });
          return;
        }
        this.tab.set(t);
        const parts = decodeParts(this.route.snapshot.queryParamMap.get('partes'));
        this.tabParts.set(parts);
        this.splitParts.set(this.clampParts(Number(this.route.snapshot.queryParamMap.get('dividir') ?? 1)));
        this.updateLines(() => tabLines(t, parts));
        this.refreshPrices(this.customer().id || null);
      },
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se pudo abrir la cuenta', detail: problemMessage(e) }),
    });
  }

  /** Sale del cobro sin cobrar: la cuenta queda como estaba. */
  leaveTab(): void {
    const t = this.tab();
    this.tab.set(null);
    this.tabParts.set(null);
    this.resetSale();
    void this.router.navigate(t ? ['/app/mesas/cuenta', t.id] : ['/app/mesas']);
  }

  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    warnIfUnsaved(event, this.hasUnsavedChanges());
  }

  @HostListener('window:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'F2') {
      event.preventDefault();
      this.openSearch();
    } else if (event.key === 'F4') {
      event.preventDefault();
      this.openPayment();
    } else if (this.drawerKey() && event.key === this.drawerKey()) {
      // Con un diálogo abierto (cobro, cliente…) no se abre: la tecla no debe saltarse lo que el cajero está haciendo.
      event.preventDefault();
      if (!event.repeat && !this.anyDialogOpen()) {
        void this.openDrawer();
      }
    } else if (event.key === 'Escape') {
      // Si la tecla cerró el editor de la línea o un diálogo (su máscara sigue en la página), no se cancela la venta.
      if (!this.cart()?.closeEditor() && !this.anyDialogOpen()) {
        this.cancelSale();
      }
    } else if (event.key === 'Enter' && this.receiptOpen && !isControl(event.target)) {
      event.preventDefault();
      this.receiptOpen = false;
    } else if (event.key === '?' && !this.anyDialogOpen() && this.canOpenHelpFrom(event.target)) {
      event.preventDefault();
      this.openHelp();
    }
  }

  // ---------------------------------------------------------------- caja y existencias

  cashOpened(session: CashSession): void {
    this.session.set(session);
    this.loadStock(session.branchId);
    this.loadTabFromUrl();
    this.focusScanner();
    this.offerTour();
  }

  /**
   * Existencias de la sucursal para avisar en la cuadrícula y el carrito. El backend las da paginadas (máx. 100):
   * se cargan hasta {@link STOCK_PAGES} páginas. Sin inventory:read no se muestran.
   */
  /** Qué vende la sucursal de la caja (decisión 378). Sin respuesta se queda con lo que recordaba este equipo. */
  private loadSaleCategories(branchId: string): void {
    this.organization.saleCategories(branchId).subscribe({
      next: (sale) => this.saleCategories.set(sale.allowedIds),
      error: () => this.saleCategories.set(this.myBoot()?.saleCategoryIds ?? null),
    });
  }

  /** La sucursal de la caja vende ese producto (sin restricción, cualquiera). */
  private sellsHere(categoryId: string | null | undefined): boolean {
    const allowed = this.saleCategorySet();
    return allowed === null || (!!categoryId && allowed.has(categoryId));
  }

  private loadStock(branchId: string): void {
    if (!this.auth.hasPermission('inventory:read')) {
      return;
    }
    const query = (page: number) => ({ page, size: 100, sort: 'name,asc' });
    this.inventory.stock(branchId, query(0), null).subscribe((first) => {
      const pages = Math.min(first.totalPages, STOCK_PAGES);
      const rest = Array.from({ length: Math.max(pages - 1, 0) }, (_, i) =>
        this.inventory.stock(branchId, query(i + 1), null).pipe(map((p) => p.content)));
      (rest.length ? forkJoin(rest) : of([] as StockRow[][])).subscribe((more) => {
        const rows = [first.content, ...more].flat();
        this.stock.set(new Map(rows.map((r) => [r.productId, Number(r.quantity)])));
      });
    });
  }

  // ---------------------------------------------------------------- carrito

  /** Al escribir: si parece un nombre, la cuadrícula filtra; un código (solo números) no la mueve (decisión 384). */
  codeChanged(value: string): void {
    this.typed.set(looksLikeName(value) ? value.trim() : '');
  }

  /** Esc en el campo con un nombre escrito: lo borra y vuelve la cuadrícula; sin nada escrito, Esc cancela la venta. */
  clearTyped(event: Event): void {
    if (this.code.trim()) {
      event.stopPropagation();
      this.code = '';
      this.typed.set('');
    }
  }

  scan(): void {
    const text = this.code.trim();
    if (looksLikeName(text) && this.session()) {
      // Decisión 384: un nombre escrito agrega el producto si es el único (o su SKU exacto); si hay varios, se elige.
      const choice = pickFromMatches(this.grid()?.searchMatches(text) ?? null, text);
      if (choice.kind === 'add') {
        this.pickProduct(choice.product);
        return;
      }
      if (choice.kind === 'choose') {
        this.messages.add({ severity: 'info', summary: 'Elige el producto',
          detail: `Hay ${choice.count} productos con "${text}". Toca el que es en la lista.` });
        return;
      }
    }
    const parsed = parseScan(this.code);
    if (!parsed || !this.session()) {
      return;
    }
    this.code = '';
    this.typed.set('');
    if (this.offline()) {
      this.scanOffline(parsed.code, parsed.quantity);
      return;
    }
    this.pendingLookups++;
    this.sales.lookup(parsed.code, this.customer().priceListId, this.session()?.branchId ?? null)
      .pipe(finalize(() => this.lookupDone()))
      .subscribe({
        // Etiqueta de báscula (fase 8e): la cantidad viene en el código (peso, o precio ÷ precio del producto).
        next: (found) => this.addScanned(found, parsed.quantity),
        error: (error: unknown) => {
          if (isNetworkError(error)) {
            // Se fue el internet (decisión 332): se busca en la copia del catálogo de este equipo.
            this.offlineSales.noteNetworkError();
            this.scanOffline(parsed.code, parsed.quantity);
            return;
          }
          this.payWhenReady = false; // el producto no llegó: no se abre el cobro solo
          const notFound = error instanceof HttpErrorResponse && error.status === 404;
          this.messages.add({
            severity: 'warn',
            summary: notFound ? (looksLikeName(parsed.code) ? 'Producto no encontrado' : 'Código no encontrado') : 'No se pudo agregar',
            detail: notFound
              ? (looksLikeName(parsed.code) ? `No hay productos con "${parsed.code}". Revisa cómo está escrito.`
                : `"${parsed.code}". Si no tiene código, escribe su nombre.`)
              : problemMessage(error),
          });
          this.focusScanner();
        },
      });
  }

  /** Sin conexión (decisión 332): el código se busca en la copia del catálogo de este equipo. */
  private scanOffline(code: string, quantity: number): void {
    const found = this.offlineCatalog.lookup(code);
    if (found && !this.sellsHere(this.offlineCatalog.categoryOf(found.productId))) {
      this.payWhenReady = false;
      this.messages.add({
        severity: 'warn', summary: 'No se vende aquí',
        detail: `${found.name} no se vende en ${this.session()?.branchName ?? 'esta sucursal'}.`,
      });
      this.focusScanner();
      return;
    }
    if (!found) {
      this.payWhenReady = false;
      this.messages.add({
        severity: 'warn',
        summary: 'Sin conexión',
        detail: this.offlineCatalog.ready()
          ? `"${code}" no está en la copia del catálogo de este equipo. Si no tiene código, escribe su nombre.`
          : 'Este equipo aún no tiene la copia del catálogo: se baja sola la próxima vez que haya internet.',
      });
      this.focusScanner();
      return;
    }
    this.addScanned(found, quantity);
  }

  /**
   * Lo leído por el lector. Etiqueta de báscula (fase 8e): con peso, esa es la cantidad; con precio, la cantidad que
   * cobra ese valor con el IVA del producto.
   */
  private addScanned(found: ProductLookup, multiplier: number): void {
    if (found.openPrice) {
      this.addLine(found, multiplier);
      return;
    }
    if (found.scaleAmount) {
      const quantity = quantityForAmount(Number(found.scaleAmount), Number(found.price), 0, Number(found.taxRate),
        this.config()?.pricesIncludeTax ?? true);
      if (quantity === null) {
        this.messages.add({ severity: 'warn', summary: 'Sin precio', detail: `${found.name} no tiene precio de venta.` });
        this.focusScanner();
        return;
      }
      this.addLine(found, quantity4(quantity * multiplier));
      return;
    }
    this.addLine(found, found.scaleQuantity ? quantity4(Number(found.scaleQuantity) * multiplier) : multiplier);
  }

  /** Agrega el producto; uno de precio libre (decisión 253) primero pide el precio. */
  addLine(found: ProductLookup, quantity: number): void {
    if (this.tab()) {
      this.messages.add({ severity: 'info', summary: 'Estás cobrando una cuenta', detail: 'Agrega los productos en la cuenta.' });
      this.focusScanner();
      return;
    }
    if (found.openPrice) {
      if (!this.auth.hasPermission(OPEN_PRICE_PERMISSION)) {
        this.messages.add({
          severity: 'warn',
          summary: 'Producto de precio libre',
          detail: `Tu usuario no puede vender ${found.name}: pídele el permiso al dueño del negocio.`,
        });
        this.focusScanner();
        return;
      }
      this.askOpenPrice(found, quantity);
      return;
    }
    this.withModifiers(found, quantity, Number(found.price));
  }

  /** Si el producto tiene adiciones (Fase 12b-1), primero se eligen; si no, va directo al carrito. */
  private withModifiers(found: ProductLookup, quantity: number, unitPrice: number): void {
    const groups = groupsFor(this.modifierCatalog(), found.productId);
    if (groups.length === 0) {
      this.pushLine(found, quantity, unitPrice);
      return;
    }
    this.modifierPending.set({ found, quantity, unitPrice, groups });
    this.modifierOpen = true;
  }

  modifiersPicked(pick: ModifierPick): void {
    const pending = this.modifierPending();
    this.modifierOpen = false;
    this.modifierPending.set(null);
    if (pending) {
      this.pushLine(pending.found, pending.quantity, pending.unitPrice, pick.modifiers, pick.note);
    }
  }

  modifiersCancelled(): void {
    this.modifierOpen = false;
    this.modifierPending.set(null);
    this.focusScanner();
  }

  private pushLine(found: ProductLookup, quantity: number, unitPrice: number, modifiers: CartModifier[] = [],
                   note = ''): void {
    // Cada línea de precio libre va aparte: dos impresiones pueden tener precios distintos. Con adiciones o nota, el
    // mismo producto suma cantidad solo si lleva lo mismo (un granizado grande y uno mediano van aparte).
    const key = found.openPrice
      ? `${found.productId}|${found.unitId}|${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      : lineKey(found.productId, found.unitId, modifiers, note);
    this.updateLines((list) => {
      const existing = list.findIndex((l) => l.key === key);
      if (existing >= 0) {
        return list.map((l, i) => (i === existing ? { ...l, quantity: quantity4(l.quantity + quantity) } : l));
      }
      return [...list, {
        key, productId: found.productId, sku: found.sku, name: found.name, unitId: found.unitId,
        unitCode: found.unitCode, quantity: quantity4(quantity), unitPrice, discountPercent: 0,
        taxRate: Number(found.taxRate), trackInventory: found.trackInventory, factor: Number(found.factor) || 1,
        ...(found.openPrice ? { openPrice: true } : {}),
        ...(modifiers.length > 0 ? { modifiers } : {}),
        ...(note ? { note } : {}),
      }];
    });
    this.focusScanner();
  }

  // ---------------------------------------------------------------- precio libre

  private askOpenPrice(found: ProductLookup, quantity: number): void {
    this.openPriceItem.set({ found, quantity });
    this.openPriceValue = Number(found.price) > 0 ? Number(found.price) : null;
    this.openPriceOpen = true;
  }

  confirmOpenPrice(): void {
    const item = this.openPriceItem();
    const price = Number(this.openPriceValue);
    if (!item || !(price > 0)) {
      return;
    }
    this.openPriceItem.set(null);
    this.openPriceOpen = false;
    this.withModifiers(item.found, item.quantity, Math.round(price * 100) / 100);
  }

  openPriceClosed(): void {
    this.openPriceItem.set(null);
    this.focusScanner();
  }

  focusOpenPrice(): void {
    setTimeout(() => {
      const input = document.getElementById('open-price') as HTMLInputElement | null;
      focusOnDesktop(input, true);
    }, 0);
  }

  /** Precio de una línea de precio libre, cambiado en el editor del carrito. */
  setPrice(change: LinePriceChange): void {
    if (!(change.unitPrice > 0)) {
      return;
    }
    this.updateLines((list) => list.map((l) => (l.key === change.key && l.openPrice ? { ...l, unitPrice: change.unitPrice } : l)));
    this.focusScanner();
  }

  setQuantity(change: LineQuantityChange): void {
    const quantity = quantity4(change.quantity);
    if (!(quantity > 0)) {
      return;
    }
    this.updateLines((list) => list.map((l) => (l.key === change.key ? { ...l, quantity } : l)));
    this.focusScanner();
  }

  /**
   * Nota de una línea (Fase 12b-1). La nota es parte de la clave: si ya hay otra línea igual con esa nota, se unen
   * (sumando la cantidad).
   */
  setNote(change: LineNoteChange): void {
    this.updateLines((list) => {
      const line = list.find((l) => l.key === change.key);
      if (!line) {
        return list;
      }
      const note = change.note.trim();
      const key = line.openPrice ? line.key : lineKey(line.productId, line.unitId, line.modifiers ?? [], note);
      const { note: _old, ...rest } = line;
      const updated: CartLine = { ...rest, key, ...(note ? { note } : {}) };
      const twin = list.find((l) => l.key === key && l !== line);
      if (twin) {
        return list.filter((l) => l !== line).map((l) => (l === twin ? { ...l, quantity: quantity4(l.quantity + line.quantity) } : l));
      }
      return list.map((l) => (l === line ? updated : l));
    });
    this.focusScanner();
  }

  setDiscount(change: LineDiscountChange): void {
    const discount = Math.min(Math.max(change.discountPercent, 0), this.maxDiscount());
    this.updateLines((list) => list.map((l) => (l.key === change.key ? { ...l, discountPercent: discount } : l)));
    this.focusScanner();
  }

  removeLine(key: string): void {
    this.updateLines((list) => list.filter((l) => l.key !== key));
    this.focusScanner();
  }

  /** "Deshacer": vuelve a poner la línea en su lugar (si mientras tanto se escaneó de nuevo, suma la cantidad). */
  restoreLine(removed: RemovedLine): void {
    this.updateLines((list) => {
      if (list.some((l) => l.key === removed.line.key)) {
        return list.map((l) => (l.key === removed.line.key ? { ...l, quantity: quantity4(l.quantity + removed.line.quantity) } : l));
      }
      const copy = [...list];
      copy.splice(Math.min(removed.index, copy.length), 0, removed.line);
      return copy;
    });
    this.focusScanner();
  }

  cancelSale(): void {
    if (this.tab()) {
      this.leaveTab();
      return;
    }
    if (this.lines().length === 0) {
      return;
    }
    this.confirm.ask({
      header: 'Cancelar venta',
      message: '¿Quitar todos los productos de esta venta?',
      acceptLabel: 'Cancelar venta',
      rejectLabel: 'Seguir vendiendo',
      danger: true,
      accept: () => this.resetSale(),
      reject: () => this.focusScanner(),
    });
  }

  toggleFavorite(product: Product): void {
    const next = toggleFavorite(this.favorites(), product.id);
    this.favorites.set(next);
    saveFavorites(this.auth.tenantId(), next);
  }

  toggleKeyboard(): void {
    this.keyboard.update((on) => !on);
    this.focusScanner();
  }

  // ---------------------------------------------------------------- búsqueda y cliente

  openSearch(): void {
    if (!this.session() || this.anyDialogOpen()) {
      return;
    }
    this.cart()?.closeEditor();
    this.searchText = this.code.trim();
    this.code = '';
    this.searchRows.set([]);
    this.searched.set(false);
    this.searchOpen = true;
    if (this.searchText) {
      this.runSearch();
    }
  }

  runSearch(): void {
    const text = this.searchText.trim();
    if (!text) {
      return;
    }
    if (this.offline()) {
      // Sin conexión (decisión 332): en la copia del catálogo; cada talla sale como un producto.
      this.searchRows.set(this.offlineCatalog.search(text).filter((i) => this.sellsHere(i.categoryId)).map((i): SearchRow => ({
        kind: 'product', id: i.productId,
        product: { id: i.productId, sku: i.sku, name: i.name, salePrice: i.price, openPrice: i.openPrice } as Product,
      })));
      this.searched.set(true);
      return;
    }
    // Productos sin tallas y modelos por nombre (una fila por modelo, aunque tenga muchas tallas). Si no hay nada, se
    // busca entre las tallas (p. ej. el SKU o el código de una talla) y se juntan por modelo.
    const branchId = this.saleCategories() === null ? null : (this.session()?.branchId ?? null);
    forkJoin({
      products: this.catalog.products({ page: 0, size: 20, search: text, includeVariants: false, branchId }),
      models: this.catalog.productModels({ page: 0, size: 10, search: text, branchId }),
    }).pipe(
      switchMap(({ products, models }) => {
        const rows = searchRows(products.content.filter((p) => p.active), models.content.filter((m) => m.active));
        return rows.length > 0 ? of(rows)
          : this.catalog.products({ page: 0, size: 20, search: text, branchId })
            .pipe(map((page) => groupSearchResults(page.content.filter((p) => p.active))));
      }),
    ).subscribe((rows) => {
      this.searchRows.set(rows);
      this.searched.set(true);
    });
  }

  /** Desde la cuadrícula o la búsqueda: el precio lo calcula el servidor para el cliente de la venta. */
  pickProduct(product: Product): void {
    // Con un nombre escrito, al agregar se limpia el campo y la cuadrícula vuelve a su pestaña (decisión 384).
    if (this.typed()) {
      this.code = '';
      this.typed.set('');
    }
    const choices = this.offline()
      ? offlinePresentationChoices(this.offlineCatalog.rowsOf(product.id), product.id)
      : presentationChoices(product);
    if (choices.length > 1 && this.session()) {
      // Decisión 402: con presentaciones (canasta, caja…) se pregunta cuál; antes siempre entraba la unidad.
      this.searchOpen = false;
      this.presentationPending.set({ product, choices });
      this.presentationOpen = true;
      return;
    }
    this.addById(product.id);
  }

  /** En el computador, el foco va a la primera opción: Enter la elige y las flechas/Tab recorren las demás. */
  focusPresentation(): void {
    setTimeout(() => focusOnDesktop(document.querySelector<HTMLElement>('[data-presentation="0"]')), 0);
  }

  pickPresentation(choice: PresentationChoice): void {
    const pending = this.presentationPending();
    this.presentationOpen = false;
    if (pending) {
      this.addById(pending.product.id, choice.unitId);
    }
  }

  /** Un modelo con tallas (cuadrícula o búsqueda): se abre la ventana para elegir la talla. */
  openModel(modelId: string): void {
    if (!this.session()) {
      return;
    }
    this.catalog.productModel(modelId).subscribe((model) => {
      this.searchOpen = false;
      this.variantModel.set(model);
      this.variantOpen = true;
    });
  }

  pickVariant(variant: ProductVariant): void {
    this.variantOpen = false;
    this.addById(variant.productId);
  }

  private addById(productId: string, unitId: string | null = null): void {
    if (this.offline()) {
      this.addOffline(productId, unitId);
      return;
    }
    this.pendingLookups++;
    this.sales.price(productId, unitId, this.customer().id || null)
      .pipe(finalize(() => this.lookupDone()))
      .subscribe({
        next: (price) => {
          this.searchOpen = false;
          this.addLine(price, 1);
        },
        error: (error: unknown) => {
          if (isNetworkError(error)) {
            this.offlineSales.noteNetworkError();
            this.addOffline(productId, unitId);
            return;
          }
          this.payWhenReady = false;
        },
      });
  }

  /** Sin conexión (decisión 332): el precio de la copia del catálogo. */
  private addOffline(productId: string, unitId: string | null = null): void {
    const price = this.offlineCatalog.price(productId, unitId);
    if (!price) {
      this.payWhenReady = false;
      this.messages.add({ severity: 'warn', summary: 'Sin conexión',
        detail: 'Ese producto no está en la copia del catálogo de este equipo.' });
      return;
    }
    this.searchOpen = false;
    this.addLine(price, 1);
  }

  openCustomers(): void {
    this.customerText = '';
    this.customerResults.set([]);
    this.customerOpen = true;
  }

  runCustomerSearch(): void {
    this.parties.search('customers', { page: 0, size: 10 }, this.customerText.trim() || null, false)
      .subscribe((page) => this.customerResults.set(page.content));
  }

  pickCustomer(party: Party): void {
    this.setCustomer({
      id: party.id,
      name: party.displayName,
      document: `${documentShortLabel(party.documentType)} ${party.formattedDocument}`,
      priceListId: party.priceListId,
    });
  }

  resetCustomer(): void {
    this.setCustomer({ id: this.config()?.finalConsumerId ?? '', name: 'Consumidor final', document: '222222222222', priceListId: null });
  }

  /** "Registrar cliente nuevo" sin salir de la venta: el carrito sigue igual. Usa lo que se buscó (documento o nombre). */
  openNewCustomer(): void {
    this.newCustomer()?.prepare(this.customerText);
    this.customerOpen = false;
    this.newCustomerOpen = true;
  }

  /** Al cerrar el formulario (guardado o cancelado) el lector vuelve a tener el foco. */
  newCustomerVisible(visible: boolean): void {
    this.newCustomerOpen = visible;
    if (!visible) {
      this.focusScanner();
    }
  }

  customerCreated(party: Party): void {
    this.newCustomerOpen = false;
    this.pickCustomer(party);
    this.focusScanner();
  }

  // ---------------------------------------------------------------- ventas en espera

  /** "Pausar venta": pide un nombre para reconocerla (sugiere el del cliente). */
  openHold(): void {
    // Con un código buscándose, el producto llegaría después a la venta siguiente.
    if (!this.session() || this.lines().length === 0 || this.saving() || this.pendingLookups > 0 || this.anyDialogOpen()) {
      return;
    }
    this.cart()?.closeEditor();
    this.reloadHeld();
    if (this.held().length >= MAX_HELD) {
      this.messages.add({
        severity: 'warn',
        summary: `Ya tienes ${MAX_HELD} ventas en espera`,
        detail: 'Retoma o descarta alguna para pausar esta.',
      });
      return;
    }
    this.holdLabel = defaultHoldLabel(this.customer().name, this.isFinalConsumer(), this.held());
    this.holdOpen = true;
  }

  confirmHold(): void {
    if (this.lines().length === 0 || this.saving()) {
      this.holdOpen = false;
      return;
    }
    // Se relee lo guardado: otra pestaña del mismo usuario pudo pausar o retomar mientras tanto.
    const current = this.reloadHeld();
    const label = this.holdLabel.trim() || defaultHoldLabel(this.customer().name, this.isFinalConsumer(), current);
    this.storeHeld([newHeldSale(label, this.customer(), this.lines()), ...current]);
    this.holdOpen = false;
    this.resetSale();
    this.messages.add({ severity: 'info', summary: 'Venta en espera', detail: `"${label}". Retómala desde "En espera".`, life: 4000 });
  }

  openHeld(): void {
    if (this.anyDialogOpen()) {
      return;
    }
    this.cart()?.closeEditor();
    this.reloadHeld();
    this.heldOpen = true;
  }

  /**
   * Vuelve a poner la venta pausada en el carrito y pide los precios vigentes. Si había otra venta en curso, esa
   * queda en espera (no se pierde nada).
   */
  resumeHeld(sale: HeldSale): void {
    if (this.saving() || this.pendingLookups > 0) {
      return;
    }
    const current = this.reloadHeld();
    const target = current.find((h) => h.id === sale.id);
    if (!target) {
      this.messages.add({ severity: 'warn', summary: 'Esa venta ya no está en espera', detail: 'Se retomó o descartó en otra pestaña.' });
      return;
    }
    let rest = current.filter((h) => h.id !== target.id);
    if (this.lines().length > 0) {
      const label = defaultHoldLabel(this.customer().name, this.isFinalConsumer(), rest);
      rest = [newHeldSale(label, this.customer(), this.lines()), ...rest];
      this.messages.add({ severity: 'info', summary: 'La venta que tenías quedó en espera', detail: `"${label}".`, life: 4000 });
    }
    this.storeHeld(rest);
    this.heldOpen = false;
    this.cart()?.clearUndo();
    this.payments = [];
    this.mixed = false;
    this.customer.set({ ...target.customer });
    this.loadCredit(target.customer.id);
    this.updateLines(() => target.lines.map((l) => ({ ...l })));
    this.refreshPrices(target.customer.id || null);
    this.focusScanner();
  }

  discardHeld(sale: HeldSale): void {
    this.confirm.ask({
      header: 'Descartar venta en espera',
      message: `¿Borrar "${sale.label}"? Sus productos no se pueden recuperar.`,
      acceptLabel: 'Descartar',
      rejectLabel: 'Conservar',
      danger: true,
      accept: () => this.storeHeld(this.reloadHeld().filter((h) => h.id !== sale.id)),
    });
  }

  heldSummary(sale: HeldSale): string {
    const total = cartTotals(sale.lines, this.config()?.pricesIncludeTax ?? true).total;
    const count = sale.lines.length;
    return `${count} ${count === 1 ? 'producto' : 'productos'} · ${formatCop(total)} · ${heldAge(sale.heldAt)}`;
  }

  focusHoldLabel(): void {
    setTimeout(() => {
      const input = this.holdLabelInput()?.nativeElement;
      focusOnDesktop(input, true);
    }, 0);
  }

  /** Celular: "Ver venta" baja hasta el carrito. */
  showCart(): void {
    document.getElementById('pos-cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Otra pestaña cambió las ventas en espera: se actualiza el botón "En espera". */
  @HostListener('window:storage', ['$event'])
  protected storageChanged(event: StorageEvent): void {
    const tenantId = this.auth.tenantId();
    const userId = this.auth.user()?.id;
    if (tenantId && userId && event.key === heldKey(tenantId, userId)) {
      this.reloadHeld();
    }
  }

  private reloadHeld(): HeldSale[] {
    const list = loadHeld(this.auth.tenantId(), this.auth.user()?.id ?? null);
    this.held.set(list);
    return list;
  }

  private storeHeld(list: HeldSale[]): void {
    this.held.set(list);
    saveHeld(this.auth.tenantId(), this.auth.user()?.id ?? null, list);
  }

  private isFinalConsumer(): boolean {
    const id = this.customer().id;
    return !id || id === this.config()?.finalConsumerId;
  }

  /** Cambia el cliente y vuelve a pedir el precio de cada línea (puede tener otra lista de precios). */
  private setCustomer(choice: CustomerChoice): void {
    this.customerOpen = false;
    this.customer.set(choice);
    this.loadCredit(choice.id);
    this.refreshPrices(choice.id || null);
  }

  /** Saldo y cupo de fiado del cliente (sin credit:read o con error, no se ofrece Fiado). */
  private loadCredit(customerId: string): void {
    this.customerCredit.set(null);
    if (!customerId || customerId === this.config()?.finalConsumerId || !this.auth.hasPermission('credit:read')) {
      return;
    }
    this.credit.account(customerId).pipe(catchError(() => of(null))).subscribe((account) => {
      // Si mientras tanto cambió el cliente, la respuesta ya no aplica.
      if (this.customer().id === customerId) {
        this.customerCredit.set(account);
      }
    });
  }

  /**
   * Adiciones de una venta retomada con su precio vigente (Fase 12b-1). Si alguna ya no existe, la línea queda igual y
   * se avisa: el servidor la rechazaría al cobrar.
   */
  private refreshModifierPrices(): void {
    const catalog = this.modifierCatalog();
    if (!catalog || !this.lines().some((l) => l.modifiers?.length)) {
      return;
    }
    const stale: string[] = [];
    this.updateLines((list) => list.map((l) => {
      const updated = repriceModifiers(l, catalog);
      if (updated === null) {
        stale.push(l.name);
        return l;
      }
      return updated;
    }));
    if (stale.length > 0) {
      this.messages.add({
        severity: 'warn',
        summary: 'Adiciones que ya no existen',
        detail: `${stale.join(', ')}: quítalo y vuelve a agregarlo con sus adiciones.`,
      });
    }
  }

  /** Vuelve a pedir el precio vigente de cada línea para el cliente. */
  private refreshPrices(customerId: string | null): void {
    const current = this.lines();
    if (current.length === 0) {
      return;
    }
    // Un producto que ya no se puede vender (p. ej. desactivado mientras la venta estaba en espera) no impide
    // actualizar los demás: su línea queda igual y se avisa.
    forkJoin(current.map((l) => this.sales.price(l.productId, l.unitId, customerId).pipe(catchError(() => of(null)))))
      .subscribe((results) => {
        const prices = results.filter((p): p is ProductLookup => p !== null);
        this.updateLines((list) => list.map((l) => {
          const price = prices.find((p) => p.productId === l.productId && p.unitId === l.unitId);
          if (!price) {
            return l;
          }
          // Precio libre (según el servidor, por si el producto cambió): se conserva el que escribió el cajero y solo
          // se actualiza el impuesto. Si dejó de ser libre, toma el precio de la lista como cualquier línea.
          if (price.openPrice && l.openPrice) {
            return { ...l, taxRate: Number(price.taxRate), ...productData(price) };
          }
          const { openPrice: _wasOpen, ...rest } = l;
          return { ...rest, unitPrice: Number(price.price), taxRate: Number(price.taxRate), ...productData(price) };
        }));
        this.refreshModifierPrices();
        const failed = current.filter((l, i) => results[i] === null);
        if (failed.length > 0) {
          this.messages.add({
            severity: 'warn',
            summary: 'No se pudo actualizar el precio',
            detail: `${failed.map((l) => l.name).join(', ')}. Revisa ${failed.length === 1 ? 'ese producto' : 'esos productos'} antes de cobrar.`,
            life: 8000,
          });
        }
      });
  }

  // ---------------------------------------------------------------- cobro

  openPayment(): void {
    if (this.pendingLookups > 0) {
      // F4 justo después de escanear: se abre cuando llegue el último producto.
      this.payWhenReady = true;
      return;
    }
    if (!this.session() || this.lines().length === 0 || this.anyDialogOpen()) {
      return;
    }
    this.cart()?.closeEditor();
    const cash = this.payMethods().find((m) => m.affectsCash) ?? this.payMethods()[0];
    this.mixed = false;
    // Mesa (Fase 12b-5): se propone la propina sugerida, si el negocio la tiene; el cliente decide.
    this.tipChoice.set(this.tab() && this.tipPercent() > 0 ? 'suggested' : 'none');
    this.customTip.set(null);
    this.tipMethod.set(null);
    this.withholdingBox()?.reset();
    this.withheld.set(NO_WITHHOLDING);
    this.payments = cash ? [this.draft(cash, this.due())] : [];
    this.paymentsRevision.update((n) => n + 1);
    this.idempotencyKey ??= newIdempotencyKey('sale');
    this.loadDispensing();
    this.payOpen = true;
    this.openDrawerOnCharge();
  }

  /** Ya se abrió el cajón para este cobro: al registrarlo en efectivo no se vuelve a abrir. */
  private drawerOpenedForCharge = false;
  /** Lo mismo de la venta que se acaba de registrar (resetSale limpia el de arriba antes de afterSale). */
  private drawerOpenedForLastSale = false;

  /**
   * "Abrir el cajón apenas toque Cobrar o F4" (Ajustes → Impresora de este equipo): el cajero tiene las vueltas a
   * mano mientras el cliente paga. Queda en la auditoría como "Abrir cajón" porque la venta aún no existe.
   */
  private openDrawerOnCharge(): void {
    if (this.drawerOpenedForCharge || !this.printer.prefs().drawerOnCharge || !this.canOpenDrawer()) {
      return;
    }
    this.drawerOpenedForCharge = true;
    this.drawerService.open('Al abrir el cobro').catch((e: unknown) => {
      this.drawerOpenedForCharge = false;
      this.printerFailed('No se abrió el cajón', e);
    });
  }

  /** Con el módulo Medicamentos, qué líneas del carrito se venden con fórmula (Fase 13-4). Mesas: no aplica. */
  private loadDispensing(): void {
    this.dispensing.set([]);
    this.rx = emptyDispensation();
    this.rxRevision.update((n) => n + 1);
    if (this.tab() || !this.auth.hasPermission('module:medicines')) {
      return;
    }
    const ids = [...new Set(this.lines().map((l) => l.productId))];
    this.pharmacy.dispensing(ids).pipe(catchError(() => of([] as DispensingInfo[])))
      .subscribe((list) => this.dispensing.set(list));
  }

  protected dispensingNames(): string {
    const ids = new Set(this.dispensing().map((d) => d.productId));
    return [...new Set(this.lines().filter((l) => ids.has(l.productId)).map((l) => l.name))].join(', ');
  }

  private lookupDone(): void {
    this.pendingLookups = Math.max(0, this.pendingLookups - 1);
    if (this.pendingLookups === 0 && this.payWhenReady) {
      this.payWhenReady = false;
      this.openPayment();
    }
  }

  /**
   * Lector de códigos en el campo del monto (QA UI-2): si se escanea un producto con el cobro abierto, los dígitos
   * llegan en ráfaga (menos de ~35 ms entre teclas) y reemplazaban el monto; el Enter registraba la venta con un
   * cambio absurdo. Se reconoce la ráfaga, se deja el monto como estaba y no se registra.
   */
  trackAmountTyping(event: KeyboardEvent, payment: PaymentDraft): void {
    if (event.key.length !== 1) {
      return;
    }
    const now = performance.now();
    if (this.amountTyping.count === 0 || now - this.amountTyping.last > 60) {
      this.amountTyping = { start: now, last: now, count: 0, before: payment.amount };
    }
    this.amountTyping.count++;
    this.amountTyping.last = now;
  }

  confirmFromAmount(payment: PaymentDraft): void {
    const typing = this.amountTyping;
    this.amountTyping = { start: 0, last: 0, count: 0, before: null };
    const scannerBurst = typing.count >= 6 && performance.now() - typing.start < typing.count * 35 + 60;
    if (scannerBurst) {
      payment.amount = typing.before;
      this.messages.add({
        severity: 'warn',
        summary: 'Eso parece una lectura del lector',
        detail: 'No se registró. Para agregar otro producto toca "Volver"; si no, revisa el monto y registra.',
        life: 6000,
      });
      this.focusPayment();
      return;
    }
    this.confirmPayment();
  }

  focusPayment(): void {
    setTimeout(() => {
      const input = document.getElementById('pay-0') as HTMLInputElement | null;
      focusOnDesktop(input, true);
    }, 0);
  }

  /** Sin pago mixto, cambia el medio del único pago (por el total); con pago mixto, agrega uno por lo que falta. */
  chooseMethod(method: PaymentMethod): void {
    if (this.mixed) {
      this.addPayment(method);
      return;
    }
    this.payments = [this.draft(method, this.due())];
    this.paymentsRevision.update((n) => n + 1);
    this.focusPayment();
  }

  /** Cambió la retención: con un solo medio, el valor sigue a lo que falta por cobrar. */
  protected onWithheld(result: WithholdingResult): void {
    this.withheld.set(result);
    if (this.payments.length === 1) {
      this.payments = [{ ...this.payments[0], amount: this.due() }];
      this.paymentsRevision.update((n) => n + 1);
    }
  }

  setMixed(on: boolean): void {
    this.mixed = on;
    if (!on && this.payments.length > 0) {
      this.payments = [{ ...this.payments[0], amount: this.due() }];
      this.paymentsRevision.update((n) => n + 1);
    }
  }

  selectedMethod(): string | null {
    return this.payments.length === 1 ? this.payments[0].methodId : null;
  }

  addPayment(method: PaymentMethod): void {
    const missing = this.paymentSummary().missing;
    this.payments = [...this.payments, this.draft(method, missing > 0 ? missing : null)];
    this.paymentsRevision.update((n) => n + 1);
    const index = this.payments.length - 1;
    setTimeout(() => focusOnDesktop(document.getElementById(`pay-${index}`)), 0);
  }

  removePayment(index: number): void {
    this.payments = this.payments.filter((_, i) => i !== index);
    this.paymentsRevision.update((n) => n + 1);
    if (this.payments.length <= 1) {
      this.mixed = false;
    }
  }

  /** Propina elegida (Fase 12b-5): con un solo pago, su valor sigue a lo que se recibe. */
  setTip(choice: TipChoice): void {
    this.tipChoice.set(choice);
    this.refreshDue();
  }

  refreshDue(): void {
    if (!this.mixed && this.payments.length === 1) {
      this.payments = [{ ...this.payments[0], amount: this.due() }];
    }
  }

  clampParts(value: unknown): number {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 1;
  }

  cashIndex(): number {
    return this.payments.findIndex((p) => p.affectsCash);
  }

  /** Billete recibido: lo que cubre el efectivo después de los demás pagos. */
  setCash(bill: number): void {
    const index = this.cashIndex();
    if (index < 0) {
      return;
    }
    const others = this.payments.reduce((sum, p, i) => (i === index ? sum : sum + Number(p.amount ?? 0)), 0);
    this.payments[index].amount = Math.max(bill - others, 0) || bill;
  }

  methodCode(id: string): string {
    return this.methodsById().get(id)?.code ?? '';
  }

  methodShortName(id: string): string {
    const method = this.methodsById().get(id);
    return method ? methodLabel(method.code, method.name) : '';
  }

  requiresReference(id: string): boolean {
    return this.methodsById().get(id)?.requiresReference ?? false;
  }

  missingReferences(): number[] {
    return paymentsMissingReference(this.payments, (id) => this.requiresReference(id));
  }

  paymentSummary(): PaymentSummary {
    return summarizePayments(this.due(), this.payments);
  }

  canConfirm(): boolean {
    return this.paymentSummary().valid && this.missingReferences().length === 0 && this.creditProblem() === null
      && this.rxProblem() === null && !this.saving();
  }

  /**
   * Fiado (decisión 255): solo a un cliente con cupo y, sin credit:manage, sin pasar lo disponible. El servidor lo
   * vuelve a validar con el saldo del momento.
   */
  creditProblem(): string | null {
    const fiado = this.payments
      .filter((p) => this.methodCode(p.methodId) === CREDIT_METHOD_CODE)
      .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
    if (fiado <= 0) {
      return null;
    }
    const credit = this.customerCredit();
    if (!credit || credit.creditLimit <= 0) {
      return 'Para fiar, elige un cliente con cupo de fiado.';
    }
    if (fiado > credit.available && !this.auth.hasPermission('credit:manage')) {
      return `Pasa el cupo de ${this.customer().name}: tiene disponible ${formatCop(credit.available)}. `
        + 'Cobra la diferencia con otro medio.';
    }
    return null;
  }

  confirmPayment(): void {
    if (!this.canConfirm()) {
      return;
    }
    const input: SaleInput = {
      customerId: this.customer().id && this.customer().id !== this.config()?.finalConsumerId ? this.customer().id : null,
      items: this.lines().map((l) => ({
        productId: l.productId,
        unitId: l.unitId,
        quantity: l.quantity,
        discountPercent: l.discountPercent > 0 ? l.discountPercent : null,
        unitPrice: l.unitPrice,
        ...(l.modifiers?.length ? { modifiers: l.modifiers.map((m) => ({ optionId: m.optionId, quantity: m.quantity })) } : {}),
        ...(l.note ? { note: l.note } : {}),
      })),
      payments: [...this.payments.map((p) => ({
        paymentMethodId: p.methodId,
        amount: Number(p.amount),
        reference: p.reference.trim() || null,
      })), ...(this.tab() ? [] : [withholdingPayment(this.withholdingMethodId, this.withheld())].filter((p) => p !== null))],
      expectedTotal: this.totals().total,
      notes: null,
      dispensation: toDispensationInput(this.dispensing(), this.rx),
    };
    this.idempotencyKey ??= newIdempotencyKey('sale');
    if (this.offline()) {
      if (this.tab()) {
        this.messages.add({ severity: 'warn', summary: 'Sin conexión', detail: 'Para cobrar una cuenta de mesa se necesita internet.' });
        return;
      }
      void this.saveOffline(input);
      return;
    }
    this.saving.set(true);
    const charging = this.tab();
    const request = charging
      ? this.dining.charge(charging.id, {
        customerId: input.customerId, payments: input.payments, expectedTotal: input.expectedTotal,
        ...(this.tabParts() ? { items: this.tabParts()! } : {}),
        tip: this.tip() > 0 && this.tipMethodId()
          ? { amount: this.tip(), paymentMethodId: this.tipMethodId()!,
            suggestedPercent: this.tipChoice() === 'suggested' ? this.tipPercent() : null }
          : null,
      }, this.idempotencyKey)
      : this.sales.create(input, this.idempotencyKey);
    request.subscribe({
      next: (sale) => {
        this.saving.set(false);
        this.payOpen = false;
        this.lastDelivery.set(charging?.kind === 'DELIVERY' ? [charging.label, ...deliveryLines(charging)] : []);
        this.lastSale.set(sale);
        this.resetSale();
        if (charging) {
          // Al cerrar el tiquete se vuelve a la cuenta si le falta algo por cobrar, o a las mesas (Fase 12b-5).
          this.tab.set(null);
          this.tabParts.set(null);
          this.backToTables = true;
          this.returnTabId = charging.id;
          void this.router.navigate(['/pos'], { replaceUrl: true });
        }
        this.receiptOpen = true;
        void this.afterSale(sale);
        const session = this.session();
        if (session) {
          this.loadStock(session.branchId);
        }
      },
      error: (error: unknown) => {
        this.saving.set(false);
        if (isNetworkError(error) && !charging) {
          // Se fue el internet al cobrar (decisión 332): la venta se guarda en el equipo con la misma clave, así que si
          // alcanzó a llegar al servidor no se registra dos veces.
          this.offlineSales.noteNetworkError();
          void this.saveOffline(input);
          return;
        }
        if (error instanceof HttpErrorResponse && error.status === 422) {
          // Si cerraron la caja compartida donde vendía (decisión 256), se vuelve a la apertura sin perder el carrito.
          this.cash.current().pipe(catchError(() => of(undefined))).subscribe((current) => {
            if (current === null) {
              this.payOpen = false;
              this.session.set(null);
            }
          });
        }
        if (error instanceof HttpErrorResponse && error.status === 409) {
          // Precios o impuestos cambiaron: se recargan los ajustes y el precio de cada línea.
          this.payOpen = false;
          this.sales.config().subscribe((config) => this.config.set(config));
          this.refreshPrices(this.customer().id || null);
        }
        // Un error de red conserva la clave: reintentar no duplica la venta.
      },
    });
  }

  /** Lo que no se puede cobrar sin conexión (decisión 332), o null. */
  private offlineProblem(input: SaleInput): string | null {
    if (input.customerId) {
      return 'Sin conexión se vende a Consumidor final: quita el cliente o espera el internet.';
    }
    if (input.payments.some((p) => this.methodCode(p.paymentMethodId) === CREDIT_METHOD_CODE)) {
      return 'El fiado necesita internet para revisar el cupo del cliente.';
    }
    if (input.payments.some((p) => p.paymentMethodId === this.withholdingMethodId)) {
      return 'La retención necesita internet.';
    }
    if (input.dispensation) {
      return 'La venta bajo fórmula necesita internet.';
    }
    return null;
  }

  /**
   * Venta sin conexión (decisión 332): se guarda en el equipo con un número provisional y se imprime; se envía sola al
   * volver el internet con la misma clave. Las adiciones van en la nota y en el precio de la línea.
   */
  private async saveOffline(input: SaleInput): Promise<void> {
    const session = this.session();
    const config = this.config();
    const user = this.auth.user();
    const key = this.idempotencyKey;
    if (!session || !config || !user || !key) {
      return;
    }
    const problem = this.offlineProblem(input);
    if (problem) {
      this.messages.add({ severity: 'warn', summary: 'Sin conexión', detail: problem, life: 7000 });
      return;
    }
    this.saving.set(true);
    try {
      const number = await this.offlineSales.nextNumber(session.cashRegisterId, session.registerCode ?? 'CAJA');
      const soldAt = new Date().toISOString();
      const lines = this.lines();
      const offlineInput: SaleInput = {
        ...input,
        items: lines.map((l) => ({
          productId: l.productId,
          unitId: l.unitId,
          quantity: l.quantity,
          discountPercent: l.discountPercent > 0 ? l.discountPercent : null,
          unitPrice: linePrice(l),
          ...(l.modifiers?.length || l.note
            ? { note: [modifierSummary(l), l.note ?? ''].filter((t) => t.trim()).join(' · ').slice(0, 200) }
            : {}),
        })),
        offline: { number, soldAt },
      };
      const sale = offlineSale({
        id: `offline:${key}`, number, soldAt, input: offlineInput, lines, payments: this.payments,
        methods: this.methods(), config, session, userId: user.id, userName: user.fullName,
        taxOf: (l) => {
          const p = this.offlineCatalog.price(l.productId, l.unitId);
          return { taxId: p?.taxId ?? `rate-${l.taxRate}`, taxType: p?.taxType ?? 'IVA' };
        },
      });
      await this.offlineSales.enqueue({ key, input: offlineInput, sale });
      this.payOpen = false;
      this.lastDelivery.set([]);
      this.lastSale.set(sale);
      this.resetSale();
      this.receiptOpen = true;
      void this.afterSale(sale);
    } catch {
      this.messages.add({ severity: 'error', summary: 'No se guardó la venta',
        detail: 'Este equipo no pudo guardarla. Anótala a mano y regístrala cuando vuelva el internet.', life: 10000 });
    } finally {
      this.saving.set(false);
    }
  }

  /** Al cerrar el tiquete del cobro de una cuenta, de vuelta a las mesas. */
  receiptClosed(): void {
    if (this.backToTables) {
      this.backToTables = false;
      const id = this.returnTabId;
      this.returnTabId = null;
      if (!id) {
        void this.router.navigate(['/app/mesas']);
        return;
      }
      this.dining.tab(id).subscribe({
        next: (t) => void this.router.navigate(t.status === 'OPEN' ? ['/app/mesas/cuenta', id] : ['/app/mesas']),
        error: () => void this.router.navigate(['/app/mesas']),
      });
      return;
    }
    this.focusScanner();
  }

  focusNewSale(): void {
    setTimeout(() => document.querySelector<HTMLButtonElement>('#new-sale button, button#new-sale')?.focus(), 0);
  }

  /** Con XASKA Impresora: directo a la térmica (volver a imprimir nunca abre el cajón); si no, la ventana del navegador. */
  async print(): Promise<void> {
    const sale = this.lastSale();
    if (sale && this.directPrint() && (await this.printer.ensure())) {
      await this.sendReceipt(sale, false);
      return;
    }
    printReceipt();
  }

  /**
   * Al cobrar (decisión 286): con "Imprimir solo" sale el tiquete; con "Abrir el cajón al cobrar en efectivo" y algo
   * pagado en efectivo, se abre el cajón (con el tiquete o solo). Sin el programa no hace nada (se imprime a mano).
   */
  private async afterSale(sale: Sale): Promise<void> {
    const prefs = this.printer.prefs();
    const cash = !this.drawerOpenedForLastSale && prefs.drawerOnCash && sale.payments.some((p) => this.payMethods().find((m) => m.id === p.paymentMethodId)?.affectsCash);
    if ((!prefs.autoPrint && !cash) || !this.directPrint()) {
      return;
    }
    if (!(await this.printer.ensure())) {
      return;
    }
    if (prefs.autoPrint) {
      await this.sendReceipt(sale, cash);
    } else {
      try {
        await this.printer.openDrawer();
      } catch (e: unknown) {
        this.printerFailed('No se abrió el cajón', e);
      }
    }
  }

  private async sendReceipt(sale: Sale, openDrawer: boolean): Promise<void> {
    try {
      const logo = await printableLogo(this.brandLogo(), this.width());
      await this.printer.print(receiptBytes(sale, { width: this.width(), plain: this.printer.prefs().plain, openDrawer,
        delivery: this.lastDelivery(),
        date: saleDate(sale), logo }), 'Tiquete ' + sale.documentNumber);
    } catch (e: unknown) {
      this.printerFailed('No se imprimió el tiquete', e);
    }
  }

  protected async openDrawer(): Promise<void> {
    try {
      await this.drawerService.open(null);
      this.messages.add({ severity: 'success', summary: 'Cajón abierto', life: 2000 });
    } catch (e: unknown) {
      this.printerFailed('No se abrió el cajón', e);
    }
    this.focusScanner();
  }

  private printerFailed(summary: string, e: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: e instanceof Error ? e.message : String(e), life: 7000 });
  }

  /** Cobro de una mesa partido entre cajas (decisión 294): el total y el cambio de todo. */
  protected readonly grandTotal = grandTotal;
  protected readonly grandChange = grandChange;
  protected splitText(sale: Sale): string {
    return (sale.together ?? []).map((p) => `${p.splitLabel} ${this.cop(p.total)}`).join(' · ');
  }

  /** La primera vez que este usuario ve la pantalla de venta (con la caja abierta) en este equipo. */
  private offerTour(): void {
    this.clearTourTimer();
    this.tourTimer = setTimeout(() => this.tours.offer(POS_TOUR), 500);
  }

  replayTour(): void {
    this.helpOpen = false;
    this.clearTourTimer();
    // Después de que se cierre el diálogo de atajos.
    this.tourTimer = setTimeout(() => this.tours.start(POS_TOUR), 250);
  }

  ngOnDestroy(): void {
    this.clearTourTimer();
  }

  private clearTourTimer(): void {
    if (this.tourTimer !== null) {
      clearTimeout(this.tourTimer);
      this.tourTimer = null;
    }
  }

  openHelp(): void {
    this.cart()?.closeEditor();
    this.helpOpen = true;
  }

  // ---------------------------------------------------------------- foco y estado

  keepFocus(): void {
    setTimeout(() => {
      const active = document.activeElement;
      if (!this.anyDialogOpen() && (!active || active === document.body)) {
        this.focusScanner();
      }
    }, 150);
  }

  /**
   * Con un diálogo abierto no se mueve el foco (una búsqueda que llega tarde le quitaba el foco al cobro: UI-4). Si
   * solo queda la máscara de un diálogo que se está cerrando (p. ej. la confirmación de "Cancelar venta"), se
   * reintenta unas veces hasta que desaparezca.
   */
  focusScanner(attempt = 0): void {
    setTimeout(() => {
      if (this.searchOpen || this.variantOpen || this.presentationOpen || this.customerOpen || this.payOpen || this.receiptOpen || this.helpOpen
        || this.holdOpen || this.heldOpen || this.newCustomerOpen || this.openPriceOpen) {
        return;
      }
      if (document.querySelector('.ui-dialog-mask') && attempt < 10) {
        this.focusScanner(attempt + 1);
        return;
      }
      // Decisión 314: sin mover la pantalla (en el celular, al agregar un producto subía hasta arriba).
      this.scanner()?.nativeElement.focus({ preventScroll: true });
    }, attempt === 0 ? 0 : 50);
  }

  focus(which: 'search' | 'customerSearch'): void {
    setTimeout(() => focusOnDesktop((which === 'search' ? this.search() : this.customerSearch())?.nativeElement), 0);
  }

  /** "?" abre la ayuda fuera de los campos, o desde el campo de código cuando está vacío. */
  private canOpenHelpFrom(target: EventTarget | null): boolean {
    if (target === this.scanner()?.nativeElement) {
      return this.code.trim() === '';
    }
    return !(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
      || target instanceof HTMLSelectElement);
  }

  /** Incluye la confirmación de cancelar y los diálogos que se están cerrando (su máscara sigue en la página). */
  private anyDialogOpen(): boolean {
    return this.searchOpen || this.variantOpen || this.presentationOpen || this.customerOpen || this.payOpen || this.receiptOpen || this.helpOpen
      || this.holdOpen || this.heldOpen || this.newCustomerOpen || this.openPriceOpen
      || document.querySelector('.ui-dialog-mask') !== null;
  }

  private draft(method: PaymentMethod, amount: number | null): PaymentDraft {
    return { methodId: method.id, affectsCash: method.affectsCash, amount, reference: '' };
  }

  /** Todo cambio del carrito invalida la clave de idempotencia del cobro anterior. */
  private updateLines(change: (list: CartLine[]) => CartLine[]): void {
    if (this.saving()) {
      // Mientras se registra la venta el carrito no cambia (si no, una nueva clave podía duplicarla: QA UI-3).
      return;
    }
    this.lines.update(change);
    this.idempotencyKey = null;
  }

  private resetSale(): void {
    this.drawerOpenedForLastSale = this.drawerOpenedForCharge;
    this.drawerOpenedForCharge = false;
    this.lines.set([]);
    this.idempotencyKey = null;
    this.payments = [];
    this.mixed = false;
    this.cart()?.clearUndo();
    this.resetCustomer();
    this.focusScanner();
  }
}

/** Botones, selects y el resumen de un details manejan Enter por su cuenta. */
function isControl(target: EventTarget | null): boolean {
  return target instanceof HTMLButtonElement || target instanceof HTMLSelectElement
    || (target instanceof HTMLElement && target.tagName === 'SUMMARY');
}
