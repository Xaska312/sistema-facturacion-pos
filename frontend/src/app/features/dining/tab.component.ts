import { Component, HostListener, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { DialogComponent } from '../../shared/ui/dialog.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { Observable, finalize, forkJoin } from 'rxjs';
import { Product, ProductLookup, ProductModel, ProductModelRow, ProductVariant } from '../../core/api/api.models';
import { CatalogApi } from '../../core/api/catalog.api';
import { OrganizationApi } from '../../core/api/organization.api';
import { DiningApi, DiningMenu, Floor, Precheck, Tab, TabItem, TabSummary } from '../../core/api/dining.api';
import { loadMenuChoice, menuCategoryFilter, saveMenuChoice } from './menu-form';
import { ModifiersApi, PosModifierCatalog, PosModifierGroup } from '../../core/api/modifiers.api';
import { SalesApi } from '../../core/api/sales.api';
import { AuthService } from '../../core/auth/auth.service';
import { permissionFlag } from '../../core/auth/permission-flag';
import { problemMessage } from '../../core/errors/problem';
import { CountStepperComponent } from '../../shared/forms/count-stepper.component';
import { FormDialogComponent } from '../../shared/forms/form-dialog.component';
import { XIconComponent } from '../../shared/icons/xicon.component';
import { formatCop, formatQuantity } from '../../shared/money';
import { HasUnsavedChanges, warnIfUnsaved } from '../../shared/unsaved-changes';
import { loadFavorites, saveFavorites, toggleFavorite } from '../pos/favorites';
import { groupsFor } from '../pos/modifier-choice';
import { ModifierPick, ModifierPickerComponent } from '../pos/modifier-picker.component';
import { ProductGridComponent } from '../pos/product-grid.component';
import { modifierSummary } from '../pos/sale-math';
import { VariantPickerComponent } from '../pos/variant-picker.component';
import { activeItems, CANCEL_REASONS, itemExtras, itemTotal, kindGlyph, openFor, VOID_REASONS } from './dining-labels';
import { KitchenApi } from '../../core/api/kitchen.api';
import { encodeParts } from '../pos/tab-lines';
import { liveRefresh } from '../../core/realtime/live-refresh';
import { LiveReplacedComponent } from '../../core/realtime/live-replaced.component';
import { KitchenPrinterService } from '../kitchen/kitchen-printer';
import { PrintAgentService } from '../../core/printing/print-agent.service';
import { loadReceiptWidth, printReceipt } from '../../shared/receipt/receipt-prefs';
import { PrecheckComponent } from './precheck.component';
import { PrecheckBusiness, precheckBytes } from './precheck';
import { ticketStatusLabel } from '../kitchen/ticket-labels';
import {
  PendingItem, addPending, isTakeawayNote, noteWithoutTakeaway, pendingPrice, pendingTotal, stepPending, toItemInputs,
  togglePendingTakeaway, withTakeawayNote,
} from './pending-items';

/** Producto esperando su precio libre o sus adiciones antes de entrar al pedido. */
interface Picking {
  lookup: ProductLookup;
  basePrice: number;
  groups: PosModifierGroup[];
}

/**
 * Cuenta abierta (Fase 12b-2, decisión 269): a un lado los productos para pedir (con adiciones y nota), al otro la
 * cuenta con lo ya pedido. Lo nuevo queda "por agregar" hasta tocar "Agregar a la cuenta". Desde aquí se mueve de
 * mesa, se une con otra, se cambian sus datos, se cancela o se cobra (en Vender).
 *
 * Con Cocina y comandas (Fase 12b-3, decisión 270) el botón es "Enviar a cocina": agrega y sale la comanda de una vez;
 * cada línea dice en qué comanda salió y abajo están las comandas para reimprimirlas.
 */
@Component({
  selector: 'app-tab',
  imports: [FormsModule, RouterLink, ButtonComponent, DialogComponent, AppInputDirective, SkeletonComponent, FormDialogComponent,
    LiveReplacedComponent, CountStepperComponent,
    XIconComponent, ProductGridComponent, ModifierPickerComponent, VariantPickerComponent, PrecheckComponent],
  template: `
    <app-live-replaced />
    @if (tab(); as t) {
      <header class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex items-center gap-3 min-w-0">
          <a routerLink="/app/mesas" class="back" aria-label="Volver a las mesas"><i class="pi pi-arrow-left" aria-hidden="true"></i></a>
          <span class="glyph-tile" aria-hidden="true"><app-xicon [name]="glyph(t.kind)" [size]="28" /></span>
          <div class="min-w-0">
            <h1 class="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight truncate">{{ t.label }}</h1>
            <p class="text-sm text-muted truncate">
              {{ t.zoneName ? t.zoneName + ' · ' : '' }}abierta hace {{ since(t.openedAt) }}{{ t.guests ? ' · ' + t.guests + ' personas' : '' }}{{ t.openedByName ? ' · ' + t.openedByName : '' }}
            </p>
          </div>
        </div>
        @if (isOpen()) {
          <div class="flex flex-wrap gap-2">
            <!-- Decisión 400: alguien de la mesa pide algo para llevar; va en la misma cuenta, marcado para cocina. -->
            @if (t.kind !== 'TAKEAWAY') {
              <app-button [label]="takeawayMode() ? 'Para llevar: sí' : 'Para llevar'" icon="pi pi-shopping-bag"
                          [severity]="takeawayMode() ? undefined : 'secondary'" [outlined]="!takeawayMode()"
                          [ariaLabel]="takeawayMode() ? 'Pidiendo para llevar. Toca para volver a pedir para la mesa' : 'Pedir para llevar desde esta cuenta'"
                          (clicked)="toggleTakeawayMode()" />
            }
            <app-button label="Mover" icon="pi pi-arrows-h" severity="secondary" [outlined]="true" (clicked)="openMove()" />
            <app-button label="Unir" icon="pi pi-link" severity="secondary" [outlined]="true" (clicked)="openMerge()" />
            <app-button label="Datos" icon="pi pi-user-edit" severity="secondary" [outlined]="true" (clicked)="openDetails()" />
            <app-button label="Cancelar cuenta" icon="pi pi-times" severity="danger" [text]="true" (clicked)="openCancel()" />
          </div>
        }
      </header>

      @if (!isOpen()) {
        <p class="card p-4 mb-4 font-semibold" role="status">
          {{ t.status === 'CHARGED' ? 'Esta cuenta ya se cobró.' : t.status === 'MERGED' ? 'Esta cuenta se unió a otra.' : 'Esta cuenta se canceló.' }}
          <a routerLink="/app/mesas" class="text-brand underline ml-1">Volver a las mesas</a>
        </p>
      }

      @if (t.kind === 'DELIVERY' || t.customerName || t.notes) {
        <p class="text-sm mb-4 flex flex-wrap gap-x-4 gap-y-1">
          @if (t.customerName) { <span><span class="text-muted">Cliente:</span> {{ t.customerName }}</span> }
          @if (t.phone) { <span><span class="text-muted">Teléfono:</span> {{ t.phone }}</span> }
          @if (t.address) { <span><span class="text-muted">Dirección:</span> {{ t.address }}</span> }
          @if (t.notes) { <span><span class="text-muted">Notas:</span> {{ t.notes }}</span> }
        </p>
      }

      @if (isOpen()) {
        <!-- Celular: una cosa a la vez. -->
        <div class="flex gap-2 mb-3 lg:hidden" role="tablist" aria-label="Cuenta o productos">
          <button type="button" role="tab" class="seg" [attr.aria-selected]="pane() === 'tab'" (click)="pane.set('tab')">
            Cuenta ({{ cop(t.total) }})
          </button>
          <button type="button" role="tab" class="seg" [attr.aria-selected]="pane() === 'add'" (click)="pane.set('add')">
            Pedir{{ pending().length ? ' (' + pendingCount() + ')' : '' }}
          </button>
        </div>
      }

      <div [class]="isOpen() ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]' : 'grid gap-4 max-w-2xl'">
        @if (isOpen()) {
          <section class="min-w-0 min-h-[28rem] lg:h-[calc(100dvh-14rem)] flex flex-col lg:flex" [class.hidden]="pane() !== 'add'"
                   aria-label="Productos para pedir">
            <!-- Cartas por piso (decisión 294): cada carta por separado; lo de cada una se cobra en su caja. -->
            @if (menus().length > 0) {
              <nav class="flex gap-2 overflow-x-auto pb-2 shrink-0" aria-label="Cartas">
                <button type="button" class="seg !flex-none px-4 whitespace-nowrap" [attr.aria-pressed]="menuId() === null" (click)="chooseMenu(null)">
                  Todas las cartas
                </button>
                @for (m of menus(); track m.id) {
                  <button type="button" class="seg !flex-none px-4 whitespace-nowrap" [attr.aria-pressed]="menuId() === m.id" (click)="chooseMenu(m.id)">
                    {{ m.name }}
                  </button>
                }
              </nav>
            }
            @if (takeawayMode()) {
              <p class="takeaway-banner shrink-0 mb-2" role="status">
                <i class="pi pi-shopping-bag" aria-hidden="true"></i>
                Lo que toques ahora va <strong>para llevar</strong>, en esta misma cuenta.
                <button type="button" class="underline font-semibold ml-1" (click)="toggleTakeawayMode()">Volver a la mesa</button>
              </p>
            }
            <!-- Decisión 390: buscar el plato o la bebida por el nombre en vez de recorrer las categorías. -->
            <div class="relative shrink-0 mb-2">
              <i class="pi pi-search absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true"></i>
              <input appInput type="search" class="w-full !pl-9 min-h-11" [ngModel]="term()" (ngModelChange)="term.set($event)"
                     (keydown.enter)="pickTyped($event)" (keydown.escape)="clearTerm($event)" autocomplete="off"
                     placeholder="Buscar en la carta: escribe el nombre (ej.: limonada)" aria-label="Buscar producto para pedir" />
            </div>
            <app-product-grid class="flex-1 min-h-0" [favoriteIds]="favorites()" [onlyCategories]="menuCategories()"
                              [categoryPanel]="categoryPanel()" [search]="term()" (pick)="pick($event)" (pickModel)="openModel($event)" (favoriteToggle)="toggleFavorite($event)" />
          </section>
        }

        <aside class="flex flex-col gap-3 lg:flex" [class.hidden]="isOpen() && pane() !== 'tab' && pending().length === 0"
               aria-label="Cuenta">
          @if (pending().length > 0) {
            <div class="card p-4 border-brand">
              <h2 class="font-bold mb-2">{{ canSend() ? 'Por enviar' : 'Por agregar' }}</h2>
              <ul class="divide-y divide-line" aria-label="Productos por agregar">
                @for (p of pending(); track p.key) {
                  <li class="py-2 flex items-center gap-2">
                    <div class="min-w-0 flex-1">
                      <p class="font-semibold leading-tight truncate">{{ p.name }}</p>
                      @if (p.modifiers.length) { <p class="text-xs text-brand">{{ extrasOfPending(p) }}</p> }
                      @if (isTakeaway(p.note)) { <span class="takeaway-tag">Para llevar</span> }
                      @if (cleanNote(p.note); as n) { <p class="text-xs italic text-muted">“{{ n }}”</p> }
                      <p class="text-xs text-muted">{{ cop(pendingPrice(p)) }} c/u</p>
                    </div>
                    @if (tab()?.kind !== 'TAKEAWAY') {
                      <button type="button" class="qty" [attr.aria-pressed]="isTakeaway(p.note)"
                              [attr.aria-label]="(isTakeaway(p.note) ? 'Quitar para llevar: ' : 'Marcar para llevar: ') + p.name"
                              [title]="isTakeaway(p.note) ? 'Va para llevar' : 'Marcar para llevar'" (click)="toggleLineTakeaway(p.key)">
                        <i class="pi pi-shopping-bag" aria-hidden="true"></i>
                      </button>
                    }
                    <div class="flex items-center" role="group" [attr.aria-label]="'Cantidad de ' + p.name">
                      <button type="button" class="qty" [attr.aria-label]="'Uno menos de ' + p.name" (click)="step(p.key, -1)">
                        <i class="pi pi-minus" aria-hidden="true"></i>
                      </button>
                      <span class="min-w-7 text-center font-bold tabular-nums">{{ p.quantity }}</span>
                      <button type="button" class="qty" [attr.aria-label]="'Uno más de ' + p.name" (click)="step(p.key, 1)">
                        <i class="pi pi-plus" aria-hidden="true"></i>
                      </button>
                    </div>
                  </li>
                }
              </ul>
              <app-button styleClass="w-full min-h-12 mt-3 font-bold" [icon]="canSend() ? 'pi pi-send' : 'pi pi-check'"
                        [loading]="saving()"
                        [label]="(canSend() ? 'Enviar a cocina · ' : 'Agregar a la cuenta · ') + cop(pendingSum())"
                        (clicked)="savePending()" />
            </div>
          }

          <div class="card p-4">
            <h2 class="font-bold mb-2">Pedido</h2>
            @if (isOpen() && canSend() && unsent() > 0) {
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft text-warning-soft-fg px-3 py-2 mb-2"
                   role="status">
                <span class="text-sm font-semibold">{{ unsent() === 1 ? '1 producto sin enviar' : unsent() + ' productos sin enviar' }} a cocina</span>
                <app-button label="Enviar ahora" icon="pi pi-send" size="small" [loading]="sending()" (clicked)="sendPending()" />
              </div>
            }
            @if (items().length === 0) {
              <p class="text-sm text-muted py-4 text-center">Aún no hay productos. Toca los productos para pedirlos.</p>
            } @else {
              <ul class="divide-y divide-line" aria-label="Productos de la cuenta">
                @for (i of t.items; track i.id) {
                  <li class="py-2 flex items-start gap-2" [class.opacity-50]="i.voided">
                    <span class="font-bold tabular-nums w-8 shrink-0">{{ q(i.quantity) }}</span>
                    <div class="min-w-0 flex-1">
                      <p class="font-semibold leading-tight" [class.line-through]="i.voided">{{ i.name }}</p>
                      @if (i.modifiers.length) { <p class="text-xs text-brand">{{ extras(i) }}</p> }
                      @if (isTakeaway(i.note)) { <span class="takeaway-tag">Para llevar</span> }
                      @if (cleanNote(i.note); as n) { <p class="text-xs italic text-muted">“{{ n }}”</p> }
                      <p class="text-xs text-muted">
                        @if (i.voided) {
                          Quitado por {{ i.voidedByName }}: {{ i.voidReason }}
                        } @else {
                          {{ i.addedByName }} · {{ time(i.addedAt) }}
                          @if (readyToTake(i)) {
                            <!-- Decisión 400: la cocina lo marcó listo en su pantalla; ya se puede llevar. -->
                            · <span class="font-semibold text-success">Listo en cocina ({{ i.stationName }} #{{ i.ticketNumber }})</span>
                          } @else if (i.ticketNumber) {
                            · <span class="font-semibold text-brand">{{ i.stationName }} #{{ i.ticketNumber }}</span>
                          } @else if (i.sentAt) {
                            · <span class="font-semibold text-brand">En cocina</span>
                          }
                        }
                      </p>
                    </div>
                    <span class="tabular-nums font-semibold whitespace-nowrap">{{ cop(lineTotal(i)) }}</span>
                    @if (i.saleId) {
                      <span class="paid">Cobrado</span>
                    } @else if (isOpen() && !i.voided) {
                      <button type="button" class="qty text-danger" [attr.aria-label]="'Quitar ' + i.name" (click)="askVoid(i)">
                        <i class="pi pi-trash" aria-hidden="true"></i>
                      </button>
                    }
                  </li>
                }
              </ul>
            }
            <p class="flex justify-between items-baseline mt-3 pt-3 border-t border-line">
              <span class="font-semibold">{{ t.chargedTotal > 0 ? 'Falta por cobrar' : 'Total' }}</span>
              <span class="text-2xl font-extrabold tracking-tight tabular-nums">{{ cop(t.total) }}</span>
            </p>
            @if (t.chargedTotal > 0) {
              <p class="flex justify-between text-sm text-muted">
                <span>Ya cobrado ({{ t.saleIds.length === 1 ? '1 parte' : t.saleIds.length + ' partes' }})</span>
                <span class="tabular-nums">{{ cop(t.chargedTotal) }}</span>
              </p>
            }
            <p class="text-xs text-muted">Con los precios de cuando se pidió; al cobrar se usa el precio vigente.</p>
            @if (t.tickets.length > 0) {
              <div class="mt-3 pt-3 border-t border-line">
                <h3 class="text-sm font-bold mb-1">Comandas</h3>
                <ul class="flex flex-col gap-1" aria-label="Comandas de la cuenta">
                  @for (k of t.tickets; track k.id) {
                    <li class="flex flex-wrap items-center justify-between gap-x-2 text-sm">
                      <span><span class="font-semibold">{{ k.stationName }} #{{ k.number }}</span>
                        <span class="status" [attr.data-status]="k.status">{{ statusLabel(k.status) }}</span>
                        <span class="text-muted"> · {{ time(k.sentAt) }} · {{ k.items === 1 ? '1 producto' : k.items + ' productos' }}</span></span>
                      <span class="flex gap-1">
                        @if (canSend() && k.status !== 'DELIVERED') {
                          <app-button label="Entregada" icon="pi pi-check" size="small" (clicked)="deliver(k.id)" />
                        }
                        @if (canSend()) {
                          <app-button [label]="k.printCount === 0 ? 'Imprimir' : 'Reimprimir'" icon="pi pi-print" [text]="true"
                                    size="small" (clicked)="printTicket(k.id)" />
                        }
                      </span>
                    </li>
                  }
                </ul>
              </div>
            }
            @if (isOpen() && t.tableId) {
              <!-- Pidió la cuenta (decisión 284): la mesa queda en rojo en el mapa. -->
              <app-button styleClass="w-full min-h-12 mt-3 font-semibold" [icon]="t.billRequestedAt ? 'pi pi-times' : 'pi pi-flag'"
                        [label]="t.billRequestedAt ? 'Ya no pide la cuenta' : 'Pidió la cuenta'" severity="secondary"
                        [outlined]="true" [loading]="billSaving()" (clicked)="toggleBill(t)" />
              @if (t.billRequestedAt) {
                <p class="text-xs mt-1 bill-note">Pidió la cuenta a las {{ time(t.billRequestedAt) }}: en el mapa sale en rojo.</p>
              }
            }
            @if (isOpen() && toCharge().length > 0) {
              <!-- Precuenta (decisión 380): el cliente revisa la cuenta antes de pagar; no cobra nada. -->
              <app-button styleClass="w-full min-h-12 mt-3 font-semibold" icon="pi pi-print" label="Imprimir precuenta"
                        severity="secondary" [outlined]="true" [loading]="precheckLoading()" (clicked)="printPrecheck(t)" />
            }
            @if (isOpen() && canCharge()) {
              <app-button styleClass="w-full min-h-14 mt-3 text-lg font-bold" icon="pi pi-wallet" label="Cobrar"
                        [disabled]="toCharge().length === 0 || pending().length > 0" (clicked)="openCharge()" />
              @if (pending().length > 0) {
                <p class="text-xs text-muted mt-1">Agrega lo pendiente antes de cobrar.</p>
              }
            }
          </div>
        </aside>
      </div>
    } @else if (notFound()) {
      <p class="card p-6" role="alert">No encontramos esta cuenta. <a routerLink="/app/mesas" class="text-brand underline">Volver a las mesas</a></p>
    } @else {
      <app-skeleton height="20rem" borderRadius="1.25rem" />
    }

    <!-- Cobrar (Fase 12b-5): toda la cuenta, por productos o en partes iguales. -->
    <app-dialog header="Cobrar" [(visible)]="chargeOpen" [modal]="true" [style]="{ width: '34rem' }" [breakpoints]="{ '640px': '100vw' }">
      <div class="grid gap-2 sm:grid-cols-3 mb-4" role="radiogroup" aria-label="Cómo se cobra">
        <button type="button" class="pick" role="radio" [attr.aria-checked]="chargeMode() === 'all'" (click)="chargeMode.set('all')">
          <span class="font-bold">Toda la cuenta</span><span class="text-xs text-muted">{{ cop(tab()?.total ?? 0) }}</span>
        </button>
        <button type="button" class="pick" role="radio" [attr.aria-checked]="chargeMode() === 'items'" (click)="chargeMode.set('items')">
          <span class="font-bold">Por productos</span><span class="text-xs text-muted">Cada quien lo suyo</span>
        </button>
        <button type="button" class="pick" role="radio" [attr.aria-checked]="chargeMode() === 'split'" (click)="chargeMode.set('split')">
          <span class="font-bold">Partes iguales</span><span class="text-xs text-muted">Dividir el total</span>
        </button>
      </div>
      @switch (chargeMode()) {
        @case ('items') {
          <p class="text-sm text-muted mb-2">Elige lo que paga esta persona; lo demás queda en la cuenta.</p>
          <ul class="divide-y divide-line" aria-label="Productos de esta parte">
            @for (i of toCharge(); track i.id) {
              <li class="py-2 flex items-center gap-2">
                <div class="min-w-0 flex-1">
                  <p class="font-semibold leading-tight truncate">{{ i.name }}</p>
                  <p class="text-xs text-muted">{{ q(i.quantity) }} pedidos · {{ cop(i.unitPrice) }} c/u</p>
                </div>
                <div class="flex items-center" role="group" [attr.aria-label]="'Cuántos de ' + i.name">
                  <button type="button" class="qty" [attr.aria-label]="'Uno menos de ' + i.name" (click)="pickPart(i, -1)">
                    <i class="pi pi-minus" aria-hidden="true"></i>
                  </button>
                  <span class="min-w-7 text-center font-bold tabular-nums">{{ pickedOf(i.id) }}</span>
                  <button type="button" class="qty" [attr.aria-label]="'Uno más de ' + i.name" (click)="pickPart(i, 1)">
                    <i class="pi pi-plus" aria-hidden="true"></i>
                  </button>
                </div>
              </li>
            }
          </ul>
          <app-button styleClass="w-full min-h-12 mt-3 font-bold" icon="pi pi-wallet" [disabled]="pickedTotal() <= 0"
                    [label]="'Cobrar esta parte · ' + cop(pickedTotal())" (clicked)="chargeParts()" />
        }
        @case ('split') {
          <label class="flex items-center gap-2 text-sm mb-2">
            <span class="font-semibold">Entre cuántas personas</span>
            <input appInput type="number" min="2" max="20" class="w-24" [(ngModel)]="splitInto" />
          </label>
          <p class="text-sm mb-3">Cada persona paga cerca de <strong>{{ cop(splitShare()) }}</strong> (sin propina). En el cobro
            se registran los pagos de todos; si alguno paga con otro medio, usa "Pago mixto".</p>
          <app-button styleClass="w-full min-h-12 font-bold" icon="pi pi-wallet" label="Cobrar en partes iguales"
                    [disabled]="!(splitInto >= 2 && splitInto <= 20)" (clicked)="chargeAll(splitInto)" />
        }
        @default {
          <app-button styleClass="w-full min-h-12 font-bold" icon="pi pi-wallet" [label]="'Cobrar ' + cop(tab()?.total ?? 0)"
                    (clicked)="chargeAll(1)" />
        }
      }
    </app-dialog>

    <!-- Precio libre -->
    <app-dialog header="Precio libre" [(visible)]="priceOpen" [modal]="true" [style]="{ width: '24rem' }" [breakpoints]="{ '640px': '100vw' }">
      @if (picking(); as p) {
        <form class="flex flex-col gap-3" (ngSubmit)="confirmPrice()">
          <p class="font-medium">{{ p.lookup.name }}</p>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">¿Cuánto cobras?</span>
            <input appInput name="price" type="number" min="1" inputmode="numeric" class="h-12 text-xl text-right" [(ngModel)]="typedPrice" />
          </label>
          <div class="flex justify-end gap-2">
            <app-button label="Cancelar" [text]="true" severity="secondary" (clicked)="priceOpen = false" />
            <app-button type="submit" label="Seguir" [disabled]="!(typedPrice && typedPrice > 0)" />
          </div>
        </form>
      }
    </app-dialog>

    <!-- Adiciones -->
    <app-dialog [header]="picking()?.lookup?.name ?? 'Adiciones'" [(visible)]="modifiersOpen" [modal]="true"
              [style]="{ width: '40rem' }" [breakpoints]="{ '640px': '100vw' }">
      @if (picking(); as p) {
        <app-modifier-picker [groups]="p.groups" [basePrice]="p.basePrice" (picked)="modifiersPicked($event)"
                             (cancelled)="modifiersOpen = false" />
      }
    </app-dialog>

    <!-- Tallas -->
    <app-dialog [header]="model()?.name ?? 'Elegir talla'" [(visible)]="variantOpen" [modal]="true" [style]="{ width: '40rem' }"
              [breakpoints]="{ '640px': '100vw' }">
      @if (model(); as m) {
        <app-variant-picker [model]="m" (pick)="pickVariant($event)" />
      }
    </app-dialog>

    <!-- Quitar -->
    <app-form-dialog [(visible)]="voidOpen" [header]="'Quitar ' + (voiding()?.name ?? '')" width="26rem" submitLabel="Quitar"
                     submitIcon="pi pi-trash" [destructive]="true" [dirty]="reason.length > 0"
                     [invalidMessage]="reason.trim() ? null : 'Escribe el motivo.'" [save]="voidRequest"
                     successMessage="Producto quitado" (saved)="apply($event)"
                     [description]="voiding()?.sentAt ? 'Ya salió a cocina: avísale a cocina que no lo prepare.' : null">
      <div class="flex flex-col gap-1">
        <span class="text-sm font-semibold" id="void-reasons">Motivo</span>
        <div class="flex flex-wrap gap-2 mb-1" role="group" aria-labelledby="void-reasons">
          @for (r of voidReasons; track r) {
            <button type="button" class="chip" [attr.aria-pressed]="reason === r" (click)="reason = r">{{ r }}</button>
          }
        </div>
        <label for="void-reason" class="text-sm text-muted">Otro motivo</label>
        <input appInput id="void-reason" maxlength="200" placeholder="Escribe otro motivo" [(ngModel)]="reason" />
        <small class="text-muted">Queda en la cuenta tachado y en la auditoría.</small>
      </div>
    </app-form-dialog>

    <!-- Mover -->
    <app-dialog header="Mover a otra mesa" [(visible)]="moveOpen" [modal]="true" [style]="{ width: '32rem' }" [breakpoints]="{ '640px': '100vw' }">
      @if (freeTables().length === 0) {
        <p class="text-sm text-muted">No hay mesas libres.</p>
      }
      <div class="grid gap-2 grid-cols-3 sm:grid-cols-4">
        @for (f of freeTables(); track f.id) {
          <button type="button" class="pick" (click)="move(f.id)">
            <span class="font-extrabold">{{ f.name }}</span><span class="text-xs text-muted">{{ f.zone }}</span>
          </button>
        }
      </div>
    </app-dialog>

    <!-- Unir -->
    <app-dialog header="Unir otra cuenta a esta" [(visible)]="mergeOpen" [modal]="true" [style]="{ width: '32rem' }" [breakpoints]="{ '640px': '100vw' }">
      <p class="text-sm text-muted mb-3">Sus productos pasan a esta cuenta y su mesa queda libre.</p>
      @if (otherTabs().length === 0) {
        <p class="text-sm text-muted">No hay otras cuentas abiertas.</p>
      }
      <ul class="flex flex-col gap-2">
        @for (o of otherTabs(); track o.id) {
          <li>
            <button type="button" class="pick w-full flex-row justify-between" (click)="merge(o)">
              <span class="font-bold">{{ o.label }}</span><span class="tabular-nums">{{ cop(o.total) }}</span>
            </button>
          </li>
        }
      </ul>
    </app-dialog>

    <!-- Datos -->
    <app-form-dialog [(visible)]="detailsOpen" header="Datos de la cuenta" width="28rem" autofocus="desktop" [dirty]="true"
                     [invalidMessage]="detailsProblem()" [save]="detailsRequest" successMessage="Datos guardados" (saved)="apply($event)">
      @if (tab()?.kind === 'TABLE') {
        <div class="flex flex-col gap-1">
          <span class="text-sm font-semibold">Personas</span>
          <app-count-stepper [(value)]="details.guests" />
        </div>
      }
      <div class="flex flex-col gap-1">
        <label for="d-name" class="text-sm font-semibold">Nombre del cliente</label>
        <input appInput id="d-name" maxlength="120" [(ngModel)]="details.customerName" />
      </div>
      @if (tab()?.kind === 'TAKEAWAY' || tab()?.kind === 'DELIVERY') {
        <div class="flex flex-col gap-1">
          <label for="d-phone" class="text-sm font-semibold">Teléfono</label>
          <input appInput id="d-phone" maxlength="30" [(ngModel)]="details.phone" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="d-address" class="text-sm font-semibold">Dirección</label>
          <input appInput id="d-address" maxlength="200" [(ngModel)]="details.address" />
        </div>
      }
      <div class="flex flex-col gap-1">
        <label for="d-notes" class="text-sm font-semibold">Notas</label>
        <input appInput id="d-notes" maxlength="200" [(ngModel)]="details.notes" />
      </div>
    </app-form-dialog>

    <!-- Cancelar -->
    <app-form-dialog [(visible)]="cancelOpen" header="Cancelar la cuenta" width="26rem" submitLabel="Cancelar cuenta"
                     submitIcon="pi pi-times" [destructive]="true" [dirty]="reason.length > 0"
                     [invalidMessage]="reason.trim() ? null : 'Escribe el motivo.'" [save]="cancelRequest"
                     successMessage="Cuenta cancelada" (saved)="cancelled()"
                     description="La mesa queda libre. Los productos no se cobran; todo queda en la auditoría.">
      <div class="flex flex-col gap-1">
        <span class="text-sm font-semibold" id="cancel-reasons">Motivo</span>
        <div class="flex flex-wrap gap-2 mb-1" role="group" aria-labelledby="cancel-reasons">
          @for (r of cancelReasons; track r) {
            <button type="button" class="chip" [attr.aria-pressed]="reason === r" (click)="reason = r">{{ r }}</button>
          }
        </div>
        <label for="cancel-reason" class="text-sm text-muted">Otro motivo</label>
        <input appInput id="cancel-reason" maxlength="200" placeholder="Escribe otro motivo" [(ngModel)]="reason" />
      </div>
    </app-form-dialog>

    <!-- Área de impresión de la precuenta (decisión 380); no se ve en la pantalla. -->
    @if (precheck(); as p) {
      <div class="receipt-print-root precheck-print-root">
        <app-precheck [precheck]="p" [business]="precheckBusiness()" [width]="receiptWidth" />
      </div>
    }
  `,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      min-height: 2.75rem;
      padding: 0 0.875rem;
      border-radius: 9999px;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      font-size: 0.875rem;
      font-weight: 600;
      text-align: left;
    }
    .chip[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--brand-contrast); }
    .back, .qty {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.75rem;
      height: 2.75rem;
      flex-shrink: 0;
      border-radius: 0.875rem;
    }
    .back:hover, .qty:hover { background: var(--surface-alt); }
    .glyph-tile {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 3.25rem;
      height: 3.25rem;
      border-radius: 1.125rem;
      background: var(--surface);
      border: 1px solid var(--surface-border);
      box-shadow: var(--elevation-card);
    }
    .seg {
      flex: 1;
      min-height: 2.75rem;
      border-radius: 9999px;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      font-weight: 700;
    }
    .seg[aria-selected='true'], .seg[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--brand-contrast); }
    .pick {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.125rem;
      min-height: 3.5rem;
      padding: 0.5rem 0.75rem;
      border-radius: 1rem;
      border: 1px solid var(--surface-border);
      background: var(--surface);
    }
    .pick:hover { border-color: var(--brand); }
    .pick[aria-checked='true'] { border-color: var(--brand); background: var(--brand-soft); color: var(--brand-soft-text); }
    .paid {
      align-self: center;
      padding: 0 0.5rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      font-weight: 700;
      background: var(--success-soft);
      color: var(--success-soft-text);
    }
    .status {
      margin-left: 0.375rem;
      padding: 0 0.5rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      font-weight: 700;
      background: var(--surface-alt);
    }
    .status[data-status='NEW'] { background: var(--info-soft); color: var(--info-soft-text); }
    .status[data-status='PREPARING'] { background: var(--warning-soft); color: var(--warning-soft-text); }
    .status[data-status='READY'] { background: var(--success-soft); color: var(--success-soft-text); }
    .takeaway-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
      padding: 0.5rem 0.75rem;
      border-radius: 0.75rem;
      border: 1px solid var(--warning);
      background: var(--warning-soft);
      color: var(--warning-soft-text);
      font-size: 0.875rem;
    }
    .takeaway-tag {
      display: inline-block;
      margin: 0.125rem 0;
      padding: 0 0.5rem;
      border-radius: 9999px;
      background: var(--warning-soft);
      color: var(--warning-soft-text);
      font-size: 0.75rem;
      font-weight: 700;
    }
    .qty[aria-pressed='true'] { background: var(--warning-soft); color: var(--warning-soft-text); border-color: var(--warning); }
    .bill-note { color: var(--table-bill-text); background: var(--table-bill-bg); border-radius: 0.5rem; padding: 0.25rem 0.5rem; }
  `,
})
export class TabComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(DiningApi);
  private readonly organization = inject(OrganizationApi);
  private readonly sales = inject(SalesApi);
  private readonly catalog = inject(CatalogApi);
  private readonly modifiersApi = inject(ModifiersApi);
  private readonly messages = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly printer = inject(KitchenPrinterService);
  private readonly kitchen = inject(KitchenApi);
  private readonly agent = inject(PrintAgentService);
  protected readonly statusLabel = ticketStatusLabel;
  // Precuenta (decisión 380).
  protected readonly precheck = signal<Precheck | null>(null);
  protected readonly precheckBusiness = signal<PrecheckBusiness>({ name: '', header: null });
  protected readonly precheckLoading = signal(false);
  protected readonly receiptWidth = loadReceiptWidth();

  protected readonly canCharge = permissionFlag('sales:create');
  private readonly kitchenOn = permissionFlag('module:kitchen');
  private readonly kitchenSend = permissionFlag('kitchen:send');
  /** Con Cocina y comandas: el botón envía a cocina (Fase 12b-3). */
  protected readonly canSend = computed(() => this.kitchenOn() && this.kitchenSend());
  /** Líneas vigentes que no han salido a cocina (agregadas antes de tener cocina o sin enviar). */
  protected readonly unsent = computed(() => this.items().filter((i) => !i.sentAt).length);
  protected readonly sending = signal(false);
  protected readonly tab = signal<Tab | null>(null);
  /** Decisión 400: la cocina marcó el plato listo y su comanda aún no se entrega. */
  protected readonly readyToTake = (i: TabItem): boolean => !!i.preparedAt && !i.voided
    && (this.tab()?.tickets ?? []).some((k) => k.number === i.ticketNumber && k.status !== 'DELIVERED');
  protected readonly billSaving = signal(false);
  protected readonly notFound = signal(false);
  protected readonly isOpen = computed(() => this.tab()?.status === 'OPEN');
  protected readonly items = computed(() => activeItems(this.tab()?.items ?? []));
  protected readonly pending = signal<PendingItem[]>([]);
  /** Decisión 400: lo que se toque ahora va para llevar (en la misma cuenta). */
  protected readonly takeawayMode = signal(false);
  protected readonly isTakeaway = isTakeawayNote;
  protected readonly cleanNote = noteWithoutTakeaway;
  protected readonly pendingCount = computed(() => this.pending().reduce((n, p) => n + p.quantity, 0));
  protected readonly pendingSum = computed(() => pendingTotal(this.pending()));
  protected readonly pane = signal<'tab' | 'add'>('tab');
  /** Lo que se escribe en "Buscar en la carta" (decisión 390); la lista de productos muestra solo lo que coincide. */
  protected readonly term = signal('');
  private readonly grid = viewChild(ProductGridComponent);
  protected readonly saving = signal(false);
  protected readonly favorites = signal<string[]>([]);
  private readonly modifierCatalog = signal<PosModifierCatalog | null>(null);
  private readonly floor = signal<Floor | null>(null);

  protected readonly cop = formatCop;
  protected readonly q = formatQuantity;
  protected readonly glyph = kindGlyph;
  protected readonly extras = itemExtras;
  protected readonly lineTotal = itemTotal;
  protected readonly pendingPrice = pendingPrice;

  protected readonly picking = signal<Picking | null>(null);
  protected readonly model = signal<ProductModel | null>(null);
  protected readonly voiding = signal<TabItem | null>(null);
  protected priceOpen = false;
  protected modifiersOpen = false;
  protected variantOpen = false;
  protected voidOpen = false;
  protected moveOpen = false;
  protected mergeOpen = false;
  protected detailsOpen = false;
  protected cancelOpen = false;
  protected typedPrice: number | null = null;
  protected reason = '';
  protected readonly voidReasons = VOID_REASONS;
  protected readonly cancelReasons = CANCEL_REASONS;
  protected details = { guests: null as number | null, customerName: '', phone: '', address: '', notes: '' };

  private id = '';

  /** Mesas libres de la sucursal (para mover). */
  protected readonly freeTables = computed(() => (this.floor()?.zones ?? [])
    .flatMap((z) => z.tables.filter((t) => t.tab === null).map((t) => ({ id: t.id, name: t.name, zone: z.name }))));

  /** Las demás cuentas abiertas (para unir). */
  protected readonly otherTabs = computed<TabSummary[]>(() => {
    const f = this.floor();
    if (!f) {
      return [];
    }
    const tabs = [...f.zones.flatMap((z) => z.tables.map((t) => t.tab)), ...f.others]
      .filter((t): t is TabSummary => t !== null);
    return tabs.filter((t) => t.id !== this.id);
  });

  /** Cerrar la pestaña con productos por agregar los perdería. */
  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    warnIfUnsaved(event, this.hasUnsavedChanges());
  }

  constructor() {
    // Lo que cambie en esta cuenta desde otro equipo (otro mesero, la cocina) aparece al instante (Fase 12b-4).
    liveRefresh({ when: (e) => e.tabId === this.id, load: () => this.reload(), fallbackMs: 20_000 });
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.favorites.set(loadFavorites(this.auth.tenantId()));
    this.reload();
    if (this.auth.hasPermission('module:modifiers')) {
      this.modifiersApi.pos().subscribe({ next: (c) => this.modifierCatalog.set(c), error: () => undefined });
    }
    // Decisión 402: categorías con "Todas las categorías" o en fila, según Ajustes.
    this.sales.config().subscribe({ next: (c) => this.categoryPanel.set(c.categoryPanel !== false), error: () => undefined });
  }

  protected readonly categoryPanel = signal(true);

  /** Cartas activas de la sucursal de la cuenta (decisión 294) y la elegida (se recuerda en el equipo). */
  protected readonly menus = signal<DiningMenu[]>([]);
  protected readonly menuId = signal<string | null>(loadMenuChoice());
  /** Lo que vende la sucursal (decisión 378): "Todas las cartas" no muestra lo del súper en el restaurante. */
  private readonly branchCategories = signal<string[] | null>(null);
  protected readonly menuCategories = computed(() =>
    menuCategoryFilter(this.menus(), this.menuId()) ?? this.branchCategories());

  private loadMenus(branchId: string): void {
    this.organization.saleCategories(branchId).subscribe({
      next: (sale) => this.branchCategories.set(sale.allowedIds),
      error: () => this.branchCategories.set(null),
    });
    this.api.menus(branchId).subscribe({
      next: (list) => {
        const active = list.filter((m) => m.active);
        this.menus.set(active);
        if (this.menuId() !== null && !active.some((m) => m.id === this.menuId())) {
          this.menuId.set(null);
        }
      },
      error: () => this.menus.set([]),
    });
  }

  protected chooseMenu(id: string | null): void {
    this.term.set('');
    this.menuId.set(id);
    saveMenuChoice(id);
  }

  hasUnsavedChanges(): boolean {
    return this.pending().length > 0;
  }

  private reload(): void {
    this.api.tab(this.id).subscribe({
      next: (t) => {
        if (this.tab()?.branchId !== t.branchId) {
          this.loadMenus(t.branchId);
        }
        this.tab.set(t);
      },
      error: () => this.notFound.set(true),
    });
  }

  protected apply(result: unknown): void {
    this.tab.set(result as Tab);
  }

  protected since(at: string): string {
    return openFor(at);
  }

  protected time(at: string): string {
    return new Date(at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
  }

  protected extrasOfPending(p: PendingItem): string {
    return modifierSummary(p);
  }

  // ------------------------------------------------------------------ pedir

  /**
   * Enter en la búsqueda: si queda un solo producto, se pide y se limpia el campo; con varios, se tocan en la lista.
   * Tocar un resultado no borra lo escrito, para pedir otro parecido (limonada de coco, luego de mango).
   */
  protected pickTyped(event: Event): void {
    event.preventDefault();
    const matches = this.grid()?.searchMatches(this.term().trim()) ?? null;
    if (matches?.length === 1) {
      this.pick(matches[0]);
      this.term.set('');
    }
  }

  protected clearTerm(event: Event): void {
    if (this.term()) {
      event.stopPropagation();
      this.term.set('');
    }
  }

  protected pick(product: Product): void {
    this.addById(product.id);
  }

  protected openModel(row: ProductModelRow): void {
    this.catalog.productModel(row.id).subscribe((m) => {
      this.model.set(m);
      this.variantOpen = true;
    });
  }

  protected pickVariant(variant: ProductVariant): void {
    this.variantOpen = false;
    this.addById(variant.productId);
  }

  protected toggleFavorite(product: Product): void {
    const next = toggleFavorite(this.favorites(), product.id);
    this.favorites.set(next);
    saveFavorites(this.auth.tenantId(), next);
  }

  private addById(productId: string): void {
    this.sales.price(productId, null, null).subscribe({
      next: (lookup) => {
        const picking: Picking = { lookup, basePrice: Number(lookup.price), groups: groupsFor(this.modifierCatalog(), productId) };
        this.picking.set(picking);
        if (lookup.openPrice) {
          this.typedPrice = Number(lookup.price) > 0 ? Number(lookup.price) : null;
          this.priceOpen = true;
          return;
        }
        this.continuePick(picking);
      },
      error: (e: unknown) => this.messages.add({ severity: 'warn', summary: 'No se pudo agregar', detail: problemMessage(e) }),
    });
  }

  protected confirmPrice(): void {
    const p = this.picking();
    if (!p || !(Number(this.typedPrice) > 0)) {
      return;
    }
    this.priceOpen = false;
    const next = { ...p, basePrice: Math.round(Number(this.typedPrice)) };
    this.picking.set(next);
    this.continuePick(next);
  }

  private continuePick(p: Picking): void {
    if (p.groups.length > 0) {
      this.modifiersOpen = true;
      return;
    }
    this.pushPending(p, { modifiers: [], note: '' });
  }

  protected modifiersPicked(pick: ModifierPick): void {
    this.modifiersOpen = false;
    const p = this.picking();
    if (p) {
      this.pushPending(p, pick);
    }
  }

  private pushPending(p: Picking, pick: ModifierPick): void {
    this.pending.update((list) => addPending(list, {
      productId: p.lookup.productId, unitId: p.lookup.unitId, name: p.lookup.name, quantity: 1, basePrice: p.basePrice,
      openPrice: p.lookup.openPrice === true, modifiers: pick.modifiers,
      note: this.takeawayMode() ? withTakeawayNote(pick.note, true) : pick.note,
    }));
    this.picking.set(null);
  }

  protected toggleTakeawayMode(): void {
    this.takeawayMode.update((on) => !on);
    this.pane.set('add');
  }

  protected toggleLineTakeaway(key: string): void {
    this.pending.update((list) => togglePendingTakeaway(list, key));
  }

  protected step(key: string, delta: number): void {
    this.pending.update((list) => stepPending(list, key, delta));
  }

  protected savePending(): void {
    if (this.pending().length === 0 || this.saving()) {
      return;
    }
    this.saving.set(true);
    const send = this.canSend();
    this.api.addItems(this.id, toItemInputs(this.pending()), send).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (t) => {
        this.tab.set(t);
        this.pending.set([]);
        this.takeawayMode.set(false);
        this.pane.set('tab');
        this.messages.add({ severity: 'success', summary: send ? 'Enviado a cocina' : 'Agregado a la cuenta', life: 2000 });
      },
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se agregó', detail: problemMessage(e) }),
    });
  }

  protected sendPending(): void {
    if (this.sending()) {
      return;
    }
    this.sending.set(true);
    this.api.send(this.id).pipe(finalize(() => this.sending.set(false))).subscribe({
      next: (t) => {
        this.tab.set(t);
        this.messages.add({ severity: 'success', summary: 'Enviado a cocina', life: 2000 });
      },
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se envió', detail: problemMessage(e) }),
    });
  }

  /**
   * Precuenta (decisión 380): con XASKA Impresora sale directo en la térmica; si no, por la ventana del navegador. Si
   * es una mesa, queda marcada como "Pidió la cuenta" (en rojo en el mapa).
   */
  protected printPrecheck(t: Tab): void {
    this.precheckLoading.set(true);
    forkJoin({ precheck: this.api.precheck(t.id), config: this.sales.config() })
      .pipe(finalize(() => this.precheckLoading.set(false)))
      .subscribe({
        next: ({ precheck, config }) => {
          const business = { name: config.businessName, header: config.receiptHeader ?? null };
          this.precheck.set(precheck);
          this.precheckBusiness.set(business);
          void this.sendPrecheck(precheck, business);
          if (t.tableId && !t.billRequestedAt) {
            this.api.requestBill(t.id, true).subscribe({ next: (updated) => this.tab.set(updated), error: () => undefined });
          }
        },
        error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se imprimió la precuenta', detail: problemMessage(e) }),
      });
  }

  private async sendPrecheck(p: Precheck, business: PrecheckBusiness): Promise<void> {
    if (this.auth.hasPermission('plan:direct-print') && (await this.agent.ensure())) {
      try {
        await this.agent.print(precheckBytes(p, business, this.receiptWidth, this.agent.prefs().plain), 'Precuenta ' + p.label);
        this.messages.add({ severity: 'success', summary: 'Precuenta impresa', life: 2500 });
        return;
      } catch {
        // Si la térmica no respondió, se imprime por el navegador.
      }
    }
    printReceipt('.precheck-print-root');
  }

  /** Pidió la cuenta, o se desmarca (decisión 284). */
  protected toggleBill(t: Tab): void {
    this.billSaving.set(true);
    this.api.requestBill(t.id, !t.billRequestedAt).subscribe({
      next: (updated) => {
        this.billSaving.set(false);
        this.tab.set(updated);
      },
      error: (e: unknown) => {
        this.billSaving.set(false);
        this.messages.add({ severity: 'error', summary: 'No se marcó', detail: problemMessage(e) });
      },
    });
  }

  /**
   * El plato llegó a la mesa: la comanda sale de la pantalla de cocina (Fase 12b-4). También si la cocina no la marcó
   * lista (cocinas que solo imprimen la comanda): así el mapa sabe que la mesa está comiendo (decisión 284).
   */
  protected deliver(ticketId: string): void {
    this.kitchen.setStatus(ticketId, 'DELIVERED').subscribe({
      next: () => this.reload(),
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se marcó', detail: problemMessage(e) }),
    });
  }

  /** Imprime aquí la comanda (la segunda vez queda como reimpresión en la auditoría). */
  protected printTicket(ticketId: string): void {
    this.printer.printNow(ticketId);
    this.tab.update((t) => t && {
      ...t, tickets: t.tickets.map((k) => (k.id === ticketId ? { ...k, printCount: k.printCount + 1 } : k)),
    });
  }

  // ------------------------------------------------------------------ quitar, mover, unir, datos, cancelar

  protected askVoid(item: TabItem): void {
    this.voiding.set(item);
    this.reason = '';
    this.voidOpen = true;
  }

  protected readonly voidRequest = (): Observable<Tab> =>
    this.api.voidItem(this.id, this.voiding()?.id ?? '', this.reason.trim());

  protected openMove(): void {
    this.loadFloor();
    this.moveOpen = true;
  }

  protected openMerge(): void {
    this.loadFloor();
    this.mergeOpen = true;
  }

  private loadFloor(): void {
    this.floor.set(null);
    this.api.floor(this.tab()?.branchId ?? null).subscribe((f) => this.floor.set(f));
  }

  protected move(tableId: string): void {
    this.api.move(this.id, tableId).subscribe({
      next: (t) => {
        this.moveOpen = false;
        this.tab.set(t);
        this.messages.add({ severity: 'success', summary: `Ahora es ${t.label}`, life: 2500 });
      },
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se movió', detail: problemMessage(e) }),
    });
  }

  protected merge(other: TabSummary): void {
    this.api.merge(this.id, other.id).subscribe({
      next: (t) => {
        this.mergeOpen = false;
        this.tab.set(t);
        this.messages.add({ severity: 'success', summary: `${other.label} se unió a esta cuenta`, life: 2500 });
      },
      error: (e: unknown) => this.messages.add({ severity: 'error', summary: 'No se unieron', detail: problemMessage(e) }),
    });
  }

  protected openDetails(): void {
    const t = this.tab();
    this.details = {
      guests: t?.guests ?? null, customerName: t?.customerName ?? '', phone: t?.phone ?? '', address: t?.address ?? '',
      notes: t?.notes ?? '',
    };
    this.detailsOpen = true;
  }

  protected detailsProblem(): string | null {
    if (this.tab()?.kind === 'DELIVERY' && !this.details.address.trim()) {
      return 'Escribe la dirección del domicilio.';
    }
    const g = this.details.guests;
    return g !== null && !(g >= 1 && g <= 99) ? 'Las personas van de 1 a 99.' : null;
  }

  protected readonly detailsRequest = (): Observable<Tab> => this.api.updateTab(this.id, {
    guests: this.details.guests || null,
    customerName: this.details.customerName.trim() || null,
    phone: this.details.phone.trim() || null,
    address: this.details.address.trim() || null,
    notes: this.details.notes.trim() || null,
  });

  protected openCancel(): void {
    this.reason = '';
    this.cancelOpen = true;
  }

  protected readonly cancelRequest = (): Observable<Tab> => this.api.cancel(this.id, this.reason.trim());

  protected cancelled(): void {
    this.pending.set([]);
    this.takeawayMode.set(false);
    void this.router.navigate(['/app/mesas']);
  }

  // ------------------------------------------------------------------ cobrar

  protected chargeOpen = false;
  protected readonly chargeMode = signal<'all' | 'items' | 'split'>('all');
  /** Cuántas unidades de cada línea paga esta persona (cobro por productos). */
  protected readonly picked = signal<Record<string, number>>({});
  protected splitInto = 2;
  /** Lo que falta por cobrar: ni quitado ni cobrado (Fase 12b-5). */
  protected readonly toCharge = computed(() => this.items().filter((i) => !i.saleId));
  protected readonly pickedTotal = computed(() => {
    const picked = this.picked();
    return this.toCharge().reduce((sum, i) => sum + Math.round((picked[i.id] ?? 0) * i.unitPrice), 0);
  });

  protected openCharge(): void {
    this.chargeMode.set('all');
    this.picked.set({});
    this.splitInto = Math.max(2, this.tab()?.guests ?? 2);
    this.chargeOpen = true;
  }

  protected pickedOf(id: string): number {
    return this.picked()[id] ?? 0;
  }

  protected pickPart(item: TabItem, delta: number): void {
    this.picked.update((p) => ({ ...p, [item.id]: Math.min(Number(item.quantity), Math.max(0, (p[item.id] ?? 0) + delta)) }));
  }

  protected splitShare(): number {
    const n = Math.min(20, Math.max(1, Math.floor(this.splitInto || 1)));
    return Math.ceil((this.tab()?.total ?? 0) / n);
  }

  /** El cobro se hace en Vender, con la caja abierta y el diálogo de pago de siempre. */
  protected chargeAll(parts: number): void {
    this.chargeOpen = false;
    void this.router.navigate(['/pos'], { queryParams: { cuenta: this.id, ...(parts > 1 ? { dividir: parts } : {}) } });
  }

  protected chargeParts(): void {
    const picked = this.picked();
    const parts = this.toCharge().map((i) => ({ itemId: i.id, quantity: picked[i.id] ?? 0 }));
    this.chargeOpen = false;
    void this.router.navigate(['/pos'], { queryParams: { cuenta: this.id, partes: encodeParts(parts) } });
  }
}
