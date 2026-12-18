import { Component, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { DeliveryRoute, RouteStop } from '../../core/api/api.models';
import { RoutesApi } from '../../core/api/routes.api';
import { AuthService } from '../../core/auth/auth.service';
import { permissionFlag } from '../../core/auth/permission-flag';
import { ConfirmService } from '../../shared/confirm';
import { formatDateTime } from '../../shared/format';
import { FormDialogComponent } from '../../shared/forms/form-dialog.component';
import { formatCop } from '../../shared/money';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { printReceipt } from '../../shared/receipt/receipt-prefs';
import { StatCardComponent } from '../../shared/stat-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { ButtonComponent } from '../../shared/ui/button.component';
import { ButtonLinkComponent } from '../../shared/ui/button-link.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { ToastService } from '../../shared/ui/toast.service';
import { methodLabel } from '../pos/pos-labels';
import { OrderDeliverDialogComponent } from '../orders/order-deliver-dialog.component';
import { formatDay } from '../orders/order-text';
import { RouteOrdersPickerComponent } from './route-orders-picker.component';
import { RouteSheetComponent } from './route-sheet.component';
import { NOT_DELIVERED_REASONS, STOP_RESULT, routeWhatsAppLink, stopItems } from './route-text';

/**
 * Una ruta de entrega (decisión 401). Antes de salir: el orden de las paradas, la hoja para imprimir y el envío por
 * WhatsApp al repartidor. Cuando vuelve: cada parada se marca "Entregado" (todo o parte, con cómo pagó: efectivo,
 * transferencia o fiado; se registra la venta) o "No se entregó"; al cerrar, lo que no se entregó vuelve a quedar por
 * despachar y el efectivo de la ruta se ve para cuadrarlo con lo que trae el repartidor.
 */
@Component({
  selector: 'app-route-detail',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, StatusBadgeComponent, ButtonComponent,
    ButtonLinkComponent, AppInputDirective, FormDialogComponent, OrderDeliverDialogComponent, RouteOrdersPickerComponent,
    RouteSheetComponent],
  template: `
    <app-page-header [title]="route() ? 'Ruta ' + route()!.number : 'Ruta'" [description]="subtitle()">
      <a appButton routerLink="/app/rutas" label="Todas las rutas" icon="pi pi-arrow-left" severity="secondary"
         [outlined]="true"></a>
    </app-page-header>

    @if (route(); as r) {
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <app-status-badge [status]="r.status === 'OPEN' ? 'open' : 'closed'" [label]="r.status === 'OPEN' ? 'En ruta' : 'Cerrada'" />
        @if (r.driverPhone) {
          <a class="text-sm text-brand hover:underline" [href]="'tel:' + r.driverPhone">{{ r.driverPhone }}</a>
        }
        <span class="flex-1"></span>
        @if (r.status === 'OPEN') {
          <app-button label="Imprimir hoja de ruta" icon="pi pi-print" severity="secondary" [outlined]="true"
                      (clicked)="printSheet()" />
          <a appButton label="Mandar por WhatsApp" icon="pi pi-whatsapp" severity="secondary" [outlined]="true"
             target="_blank" rel="noopener noreferrer" [href]="whatsApp(r)"></a>
          @if (canEdit()) {
            <app-button label="Agregar pedidos" icon="pi pi-plus" severity="secondary" [outlined]="true" (clicked)="openAdd()" />
            <app-button label="Cerrar ruta" icon="pi pi-check" (clicked)="askClose(r)" />
          }
        }
      </div>

      <div class="grid gap-3 grid-cols-2 xl:grid-cols-4 mb-4">
        <app-stat-card label="Paradas" [value]="'' + r.totals.stops" icon="pi pi-map-marker"
                       [hint]="r.totals.pending > 0 ? r.totals.pending + ' sin marcar' : null" />
        <app-stat-card label="Entregados" [value]="(r.totals.delivered + r.totals.partial) + ' de ' + r.totals.stops"
                       icon="pi pi-check-circle"
                       [hint]="r.totals.notDelivered > 0 ? r.totals.notDelivered + ' no se entregaron' : null" />
        <app-stat-card label="Por cobrar" [value]="cop(r.totals.toCollect)" icon="pi pi-wallet"
                       hint="De las paradas sin marcar" />
        <app-stat-card label="Efectivo que trae" [value]="cop(r.totals.cash)" icon="pi pi-money-bill"
                       hint="Lo que entró en efectivo con las entregas" />
      </div>

      @if (r.totals.methods.length > 0) {
        <section class="card p-4 mb-4 text-sm max-w-xl">
          <h2 class="font-bold tracking-tight mb-2">Lo cobrado en la ruta</h2>
          @for (m of r.totals.methods; track m.code) {
            <p class="flex justify-between py-1 border-b last:border-b-0">
              <span>{{ method(m.code, m.name) }}</span><span class="tabular-nums">{{ cop(m.amount) }}</span>
            </p>
          }
          <p class="flex justify-between pt-2 font-semibold"><span>Total entregado</span>
            <span class="tabular-nums">{{ cop(r.totals.deliveredValue) }}</span></p>
        </section>
      }

      <section class="flex flex-col gap-3 max-w-5xl">
        @for (s of r.stops; track s.id; let first = $first; let last = $last) {
          <article class="card p-4">
            <div class="flex flex-wrap items-start gap-3">
              <span class="w-9 h-9 shrink-0 rounded-full bg-surface-alt grid place-items-center font-bold tabular-nums">{{ s.position }}</span>
              <div class="flex-1 min-w-56">
                <p class="font-semibold">
                  {{ s.order.customerName }}
                  <a class="font-mono text-sm text-brand hover:underline" [routerLink]="['/app/pedidos', s.order.id]">{{ s.order.number }}</a>
                </p>
                <p class="text-sm">{{ s.order.address || 'Sin dirección' }}
                  @if (s.order.customerPhone) {
                    · <a class="text-brand hover:underline" [href]="'tel:' + s.order.customerPhone">{{ s.order.customerPhone }}</a>
                  }
                </p>
                @if (s.result === 'PENDING' || s.result === 'PARTIAL') {
                  <p class="text-sm text-muted mt-1">{{ s.result === 'PARTIAL' ? 'Falta' : 'Lleva' }}: {{ items(s) }}</p>
                }
                @if (s.order.notes) {
                  <p class="text-xs text-muted mt-1">{{ s.order.notes }}</p>
                }
                @if (s.note) {
                  <p class="text-sm mt-1">{{ s.note }}</p>
                }
                @if (s.saleNumbers.length > 0) {
                  <p class="text-xs text-muted mt-1">Venta {{ s.saleNumbers.join(', ') }} · {{ time(s.settledAt) }}</p>
                }
              </div>
              <div class="text-right">
                <app-status-badge [status]="result(s).key" [label]="result(s).label" />
                @if (s.order.status === 'OPEN' && s.order.balanceDue > 0) {
                  <p class="text-sm mt-1">Cobrar <strong class="tabular-nums">{{ cop(s.order.balanceDue) }}</strong></p>
                } @else if (s.result === 'PENDING') {
                  <p class="text-sm mt-1 text-muted">Ya está pago</p>
                }
              </div>
            </div>
            @if (r.status === 'OPEN' && canEdit()) {
              <div class="flex flex-wrap gap-2 mt-3 pl-12">
                @if (s.result === 'PENDING' || s.result === 'PARTIAL') {
                  @if (s.order.status === 'OPEN' && canSell()) {
                    <app-button [label]="s.result === 'PARTIAL' ? 'Entregar lo que falta' : 'Entregado'" icon="pi pi-check-circle"
                                size="small" (clicked)="openDeliver(s)" />
                  }
                }
                @if (s.result === 'PENDING') {
                  <app-button label="No se entregó" icon="pi pi-times" size="small" severity="secondary" [outlined]="true"
                              (clicked)="openNotDelivered(s)" />
                  <span class="flex-1"></span>
                  <app-button icon="pi pi-arrow-up" size="small" [text]="true" ariaLabel="Subir" [disabled]="first || busy()"
                              (clicked)="move(r, s, -1)" />
                  <app-button icon="pi pi-arrow-down" size="small" [text]="true" ariaLabel="Bajar" [disabled]="last || busy()"
                              (clicked)="move(r, s, 1)" />
                  <app-button label="Sacar" size="small" [text]="true" severity="danger" [disabled]="busy()"
                              (clicked)="remove(r, s)" />
                }
                @if (s.result === 'NOT_DELIVERED') {
                  <app-button label="Desmarcar" icon="pi pi-undo" size="small" [text]="true" [disabled]="busy()"
                              (clicked)="unmark(r, s)" />
                }
              </div>
            }
          </article>
        } @empty {
          <p class="text-sm text-muted">Esta ruta no tiene pedidos. Usa "Agregar pedidos".</p>
        }
      </section>

      @if (r.status === 'CLOSED') {
        <p class="text-sm text-muted mt-4">Cerrada {{ time(r.closedAt) }}{{ r.closedByName ? ' por ' + r.closedByName : '' }}.
          Lo que no se entregó sigue pendiente en su pedido y puede salir en otra ruta.</p>
      }

      <app-route-sheet class="receipt-print-root route-sheet-root" [route]="r" [businessName]="businessName()" />
    }

    <app-order-deliver-dialog [(visible)]="deliverOpen" [order]="deliverStop()?.order ?? null" [routeId]="route()?.id ?? null"
                              (routeDelivered)="delivered($event)" />

    <app-form-dialog [(visible)]="notDeliveredOpen" [header]="'No se entregó · ' + (notDeliveredStop()?.order?.customerName ?? '')"
                     submitLabel="Marcar no entregado" submitIcon="pi pi-times" [invalidMessage]="reason.trim() ? null : 'Escribe por qué.'"
                     [save]="notDeliveredRequest" [successMessage]="null" (saved)="updated($any($event))"
                     description="El pedido sigue pendiente y nada sale del inventario. Puede ir en otra ruta.">
      <div class="flex flex-wrap gap-2">
        @for (r of reasons; track r) {
          <button type="button" class="border rounded-full px-3 min-h-9 text-sm" [class.border-brand]="reason === r"
                  (click)="reason = r">{{ r }}</button>
        }
      </div>
      <label class="flex flex-col gap-1">
        <span class="text-sm font-medium">Motivo</span>
        <input appInput maxlength="255" [(ngModel)]="reason" name="reason" />
      </label>
    </app-form-dialog>

    <app-form-dialog [(visible)]="addOpen" header="Agregar pedidos a la ruta" width="44rem" submitLabel="Agregar"
                     [invalidMessage]="addSelected().size === 0 ? 'Marca al menos un pedido.' : null" [save]="addRequest"
                     [successMessage]="null" (saved)="updated($any($event))">
      <app-route-orders-picker [(selected)]="addSelected" />
    </app-form-dialog>
  `,
})
export class RouteDetailComponent implements OnInit {
  readonly id = input.required<string>();

  private readonly api = inject(RoutesApi);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private readonly messages = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly canEdit = permissionFlag('orders:create');
  protected readonly canSell = permissionFlag('sales:create');
  private readonly deliverDialog = viewChild(OrderDeliverDialogComponent);
  private readonly picker = viewChild(RouteOrdersPickerComponent);

  protected readonly route = signal<DeliveryRoute | null>(null);
  protected readonly busy = signal(false);
  protected readonly deliverStop = signal<RouteStop | null>(null);
  protected readonly notDeliveredStop = signal<RouteStop | null>(null);
  protected readonly addSelected = signal<ReadonlySet<string>>(new Set());
  protected deliverOpen = false;
  protected notDeliveredOpen = false;
  protected addOpen = false;
  protected reason = '';
  protected readonly reasons = NOT_DELIVERED_REASONS;

  protected readonly cop = formatCop;
  protected readonly items = stopItems;
  protected readonly subtitle = computed(() => {
    const r = this.route();
    return r ? [formatDay(r.routeDate), r.driverName, r.zone].filter((p) => !!p).join(' · ') : null;
  });

  ngOnInit(): void {
    this.api.get(this.id()).subscribe({
      next: (r) => this.route.set(r),
      error: () => void this.router.navigate(['/app/rutas']),
    });
  }

  protected result(stop: RouteStop) {
    return STOP_RESULT[stop.result];
  }

  protected method(code: string, name: string): string {
    return methodLabel(code, name);
  }

  protected time(value: string | null): string {
    return value ? formatDateTime(value) : '';
  }

  protected businessName(): string {
    return this.auth.currentTenant()?.tradeName ?? '';
  }

  protected whatsApp(route: DeliveryRoute): string {
    return routeWhatsAppLink(route, this.businessName() || 'Tu distribuidora');
  }

  printSheet(): void {
    printReceipt('.route-sheet-root');
  }

  openDeliver(stop: RouteStop): void {
    this.deliverStop.set(stop);
    this.deliverDialog()?.prepare(stop.order);
    this.deliverOpen = true;
  }

  delivered(route: DeliveryRoute): void {
    const stop = this.deliverStop();
    this.route.set(route);
    const now = route.stops.find((s) => s.order.id === stop?.order.id);
    this.messages.add({
      severity: 'success',
      summary: now?.result === 'PARTIAL' ? 'Entrega parcial registrada' : 'Entregado',
      detail: now?.result === 'PARTIAL' ? 'Lo que no recibió sigue pendiente en el pedido.' : undefined,
      life: 4000,
    });
  }

  openNotDelivered(stop: RouteStop): void {
    this.notDeliveredStop.set(stop);
    this.reason = '';
    this.notDeliveredOpen = true;
  }

  protected readonly notDeliveredRequest = (): Observable<DeliveryRoute> =>
    this.api.notDelivered(this.route()!.id, this.notDeliveredStop()!.order.id, this.reason.trim());

  openAdd(): void {
    this.addSelected.set(new Set());
    this.addOpen = true;
    this.picker()?.reset();
  }

  protected readonly addRequest = (): Observable<DeliveryRoute> =>
    this.api.addOrders(this.route()!.id, [...this.addSelected()]);

  updated(route: DeliveryRoute): void {
    this.route.set(route);
  }

  move(route: DeliveryRoute, stop: RouteStop, delta: number): void {
    const ids = route.stops.map((s) => s.order.id);
    const from = ids.indexOf(stop.order.id);
    const to = from + delta;
    if (to < 0 || to >= ids.length) {
      return;
    }
    [ids[from], ids[to]] = [ids[to], ids[from]];
    this.run(this.api.reorder(route.id, ids));
  }

  remove(route: DeliveryRoute, stop: RouteStop): void {
    this.confirm.ask({
      header: 'Sacar de la ruta',
      message: `${stop.order.customerName} (${stop.order.number}) vuelve a quedar por despachar.`,
      acceptLabel: 'Sacar de la ruta',
      accept: () => this.run(this.api.removeOrder(route.id, stop.order.id)),
    });
  }

  unmark(route: DeliveryRoute, stop: RouteStop): void {
    this.run(this.api.unmark(route.id, stop.order.id));
  }

  askClose(route: DeliveryRoute): void {
    const pending = route.totals.pending;
    this.confirm.ask({
      header: 'Cerrar ruta ' + route.number,
      message: (pending > 0
        ? `Quedan ${pending} ${pending === 1 ? 'parada sin marcar: quedará' : 'paradas sin marcar: quedarán'} como no entregadas y sus pedidos vuelven a quedar por despachar. `
        : '')
        + `Recibe del repartidor ${formatCop(route.totals.cash)} en efectivo.`,
      acceptLabel: 'Cerrar ruta',
      accept: () => this.run(this.api.close(route.id).pipe(tap(() =>
        this.messages.add({ severity: 'success', summary: 'Ruta cerrada', life: 3000 })))),
    });
  }

  private run(request: Observable<DeliveryRoute>): void {
    this.busy.set(true);
    request.subscribe({
      next: (r) => {
        this.route.set(r);
        this.busy.set(false);
      },
      error: () => this.busy.set(false),
    });
  }
}
