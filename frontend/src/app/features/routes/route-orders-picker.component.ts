import { Component, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AvailableOrder } from '../../core/api/api.models';
import { RoutesApi } from '../../core/api/routes.api';
import { formatCop } from '../../shared/money';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { ButtonComponent } from '../../shared/ui/button.component';
import { dueLabel } from '../orders/order-text';

/**
 * Pedidos abiertos que no van en otra ruta, para marcar los que salen (decisión 401). Se buscan por cliente, dirección
 * o número; los más urgentes primero.
 */
@Component({
  selector: 'app-route-orders-picker',
  imports: [FormsModule, AppInputDirective, ButtonComponent],
  template: `
    <form class="flex gap-2" (ngSubmit)="load()">
      <input appInput name="orderSearch" class="flex-1" [(ngModel)]="search"
             aria-label="Buscar pedido" placeholder="Cliente, barrio o dirección, o número del pedido" />
      <app-button type="submit" label="Buscar" [loading]="loading()" />
    </form>
    <div class="flex justify-between items-center text-sm mt-2">
      <span class="text-muted">{{ selected().size }} de {{ orders().length }} marcados</span>
      @if (orders().length > 0) {
        <button type="button" class="text-brand hover:underline min-h-9" (click)="toggleAll()">
          {{ selected().size === orders().length ? 'Quitar todos' : 'Marcar todos' }}
        </button>
      }
    </div>
    <ul class="border rounded-lg divide-y max-h-80 overflow-y-auto mt-1">
      @for (o of orders(); track o.id) {
        <li>
          <label class="flex items-start gap-3 px-3 py-2 min-h-11 cursor-pointer" [class.bg-surface-alt]="selected().has(o.id)">
            <input type="checkbox" class="mt-1" [checked]="selected().has(o.id)" (change)="toggle(o.id)" />
            <span class="flex-1 text-sm">
              <span class="font-medium">{{ o.customerName }}</span>
              <span class="font-mono text-muted"> · {{ o.number }}</span>
              <span class="block text-muted">{{ o.address || 'Sin dirección' }}</span>
              <span class="block text-xs" [class.text-danger]="o.overdue" [class.text-muted]="!o.overdue">
                {{ due(o) }} · {{ o.pendingItems }} {{ o.pendingItems === 1 ? 'producto' : 'productos' }}
              </span>
            </span>
            <span class="text-sm tabular-nums text-right">
              {{ cop(o.pendingTotal) }}
              @if (o.balanceDue > 0 && o.balanceDue !== o.pendingTotal) {
                <span class="block text-xs text-muted">cobrar {{ cop(o.balanceDue) }}</span>
              }
            </span>
          </label>
        </li>
      } @empty {
        <li class="p-3 text-sm text-muted">
          {{ loading() ? 'Buscando…' : 'No hay pedidos por despachar. Los pedidos que tomas en Pedidos aparecen aquí.' }}
        </li>
      }
    </ul>
  `,
})
export class RouteOrdersPickerComponent {
  private readonly api = inject(RoutesApi);

  readonly selected = model<ReadonlySet<string>>(new Set());
  protected readonly orders = signal<AvailableOrder[]>([]);
  protected readonly loading = signal(false);
  protected search = '';
  protected readonly cop = formatCop;

  load(): void {
    this.loading.set(true);
    this.api.availableOrders(this.search.trim() || null).subscribe({
      next: (list) => {
        this.orders.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /** Abre con la lista completa y nada marcado. */
  reset(): void {
    this.search = '';
    this.selected.set(new Set());
    this.load();
  }

  protected due(o: AvailableOrder): string {
    return dueLabel(o.dueDate, new Date(), o.overdue);
  }

  protected toggle(id: string): void {
    const next = new Set(this.selected());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.selected.set(next);
  }

  protected toggleAll(): void {
    this.selected.set(this.selected().size === this.orders().length ? new Set() : new Set(this.orders().map((o) => o.id)));
  }
}
