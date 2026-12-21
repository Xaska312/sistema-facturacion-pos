import { Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { DeliveryRoute, PageResponse, RouteFilter, RouteRow } from '../../core/api/api.models';
import { RoutesApi } from '../../core/api/routes.api';
import { permissionFlag } from '../../core/auth/permission-flag';
import { FormDialogComponent } from '../../shared/forms/form-dialog.component';
import { LatestRequest } from '../../shared/latest-request';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { CellTemplateDirective } from '../../shared/table/cell-template.directive';
import { DataTableComponent } from '../../shared/table/data-table.component';
import { ColumnDef, TableQuery, initialQuery, toPageQuery } from '../../shared/table/table';
import { ButtonComponent } from '../../shared/ui/button.component';
import { ButtonLinkComponent } from '../../shared/ui/button-link.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { formatDay, isoDay } from '../orders/order-text';
import { RouteOrdersPickerComponent } from './route-orders-picker.component';

const FILTERS: { value: RouteFilter; label: string }[] = [
  { value: 'OPEN', label: 'En ruta' },
  { value: 'CLOSED', label: 'Cerradas' },
  { value: 'ALL', label: 'Todas' },
];

/**
 * Rutas de entrega (decisión 401): los pedidos que salen juntos con un repartidor. "Nueva ruta" arma la ruta con los
 * pedidos por despachar; en la ruta se imprime la hoja, se manda por WhatsApp y se cierra cuando vuelve el repartidor.
 */
@Component({
  selector: 'app-routes',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatusBadgeComponent, DataTableComponent, CellTemplateDirective,
    FormDialogComponent, ButtonComponent, ButtonLinkComponent, AppInputDirective, RouteOrdersPickerComponent],
  template: `
    <app-page-header title="Rutas de entrega"
                     description="Qué pedidos salen con cada repartidor, la hoja de ruta y el cierre cuando vuelve.">
      @if (canCreate()) {
        <app-button label="Nueva ruta" icon="pi pi-plus" (clicked)="openNew()" />
      }
    </app-page-header>

    <app-data-table [columns]="columns" [page]="page()" [loading]="loading()" [trackBy]="trackById" caption="Rutas"
                    emptyIcon="pi pi-map-marker" [emptyTitle]="current === 'CLOSED' ? 'Aún no hay rutas cerradas' : 'No hay rutas en la calle'"
                    emptyMessage="Arma una ruta con los pedidos que salen hoy: quién reparte, en qué orden y cuánto debe cobrar."
                    [emptyActionLabel]="canCreate() ? 'Nueva ruta' : null" (emptyAction)="openNew()"
                    (queryChange)="load($event)">
      <label tableToolbar class="flex items-center gap-2 text-sm">
        <span class="sr-only">Mostrar</span>
        <select class="border rounded px-2 py-2" aria-label="Qué rutas mostrar" [ngModel]="current"
                (ngModelChange)="current = $event; reloadFirstPage()">
          @for (f of filters; track f.value) {
            <option [value]="f.value">{{ f.label }}</option>
          }
        </select>
      </label>
      <ng-template appCell="number" let-row>
        <a class="text-brand font-medium hover:underline font-mono" [routerLink]="['/app/rutas', row.id]">{{ row.number }}</a>
      </ng-template>
      <ng-template appCell="status" let-row>
        <app-status-badge [status]="row.status === 'OPEN' ? 'open' : 'closed'" [label]="row.status === 'OPEN' ? 'En ruta' : 'Cerrada'" />
      </ng-template>
      <ng-template appCell="progress" let-row>
        <span class="tabular-nums">{{ row.delivered + row.partial }} de {{ row.stops }}</span>
        @if (row.notDelivered > 0) {
          <span class="block text-xs text-danger">{{ row.notDelivered }} sin entregar</span>
        }
      </ng-template>
      <ng-template #actions let-row>
        <a appButton [text]="true" size="small" label="Ver" icon="pi pi-eye" [routerLink]="['/app/rutas', row.id]"></a>
      </ng-template>
    </app-data-table>

    <app-form-dialog [(visible)]="newOpen" header="Nueva ruta" width="44rem" submitLabel="Crear ruta"
                     submitIcon="pi pi-map-marker" [invalidMessage]="problem()" [save]="createRequest"
                     [successMessage]="null" description="Marca los pedidos que salen con este repartidor. El orden lo puedes cambiar después."
                     (saved)="created($any($event))">
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Repartidor</span>
          <input appInput maxlength="120" [(ngModel)]="driverName" name="driverName" placeholder="Nombre de quien reparte" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Celular <span class="text-muted font-normal">(para mandarle la ruta)</span></span>
          <input appInput maxlength="20" inputmode="tel" [(ngModel)]="driverPhone" name="driverPhone" placeholder="300 123 4567" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Fecha</span>
          <input appInput type="date" [(ngModel)]="routeDate" name="routeDate" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Zona <span class="text-muted font-normal">(opcional)</span></span>
          <input appInput maxlength="80" [(ngModel)]="zone" name="zone" placeholder="Centro, vereda La Esperanza…" />
        </label>
      </div>
      <app-route-orders-picker [(selected)]="selected" />
    </app-form-dialog>
  `,
})
export class RoutesComponent implements OnInit {
  private readonly latest = new LatestRequest();
  private readonly api = inject(RoutesApi);
  private readonly router = inject(Router);
  protected readonly canCreate = permissionFlag('orders:create');
  private readonly picker = viewChild(RouteOrdersPickerComponent);

  protected readonly filters = FILTERS;
  protected readonly page = signal<PageResponse<RouteRow> | null>(null);
  protected readonly loading = signal(true);
  protected current: RouteFilter = 'OPEN';
  private query: TableQuery = initialQuery();

  protected newOpen = false;
  protected driverName = '';
  protected driverPhone = '';
  protected routeDate = isoDay(new Date());
  protected zone = '';
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  protected readonly trackById = (row: RouteRow): string => row.id;
  protected readonly columns: ColumnDef<RouteRow>[] = [
    { header: 'Ruta', cell: (r) => r.number, template: 'number' },
    { header: 'Fecha', cell: (r) => formatDay(r.routeDate) },
    { header: 'Repartidor', cell: (r) => r.driverName },
    { header: 'Zona', cell: (r) => r.zone ?? '—', hideOnMobile: true },
    { header: 'Estado', cell: (r) => r.status, template: 'status' },
    { header: 'Entregados', cell: (r) => r.delivered, template: 'progress' },
  ];

  ngOnInit(): void {
    this.load(this.query);
  }

  load(query: TableQuery): void {
    this.query = query;
    this.loading.set(true);
    this.api.list(toPageQuery(query), this.current).pipe(this.latest.only()).subscribe({
      next: (result) => {
        this.page.set(result);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  reloadFirstPage(): void {
    this.load({ ...this.query, page: 0 });
  }

  openNew(): void {
    this.driverName = '';
    this.driverPhone = '';
    this.zone = '';
    this.routeDate = isoDay(new Date());
    this.newOpen = true;
    this.picker()?.reset();
  }

  protected problem(): string | null {
    if (!this.driverName.trim()) {
      return 'Escribe quién reparte.';
    }
    if (!this.routeDate) {
      return 'Elige la fecha.';
    }
    if (this.selected().size === 0) {
      return 'Marca al menos un pedido.';
    }
    return null;
  }

  protected readonly createRequest = (): Observable<DeliveryRoute> => this.api.create({
    routeDate: this.routeDate,
    zone: this.zone.trim() || null,
    driverName: this.driverName.trim(),
    driverPhone: this.driverPhone.trim() || null,
    notes: null,
    orderIds: [...this.selected()],
  });

  created(route: DeliveryRoute): void {
    void this.router.navigate(['/app/rutas', route.id]);
  }
}
