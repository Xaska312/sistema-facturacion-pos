import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '../../shared/ui/button.component';
import { ButtonLinkComponent } from '../../shared/ui/button-link.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { Observable } from 'rxjs';
import { DiningApi, Floor, FloorTable, Tab, TabKind } from '../../core/api/dining.api';
import { permissionFlag } from '../../core/auth/permission-flag';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { CountStepperComponent } from '../../shared/forms/count-stepper.component';
import { FormDialogComponent } from '../../shared/forms/form-dialog.component';
import { XIconComponent } from '../../shared/icons/xicon.component';
import { formatCop } from '../../shared/money';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { liveRefresh } from '../../core/realtime/live-refresh';
import { LiveReplacedComponent } from '../../core/realtime/live-replaced.component';
import { kindGlyph, openFor, splitOthers, takeawayName } from './dining-labels';
import { TablePlanComponent } from './table-plan.component';
import { MAP_STATES, MapState, stateLabel } from './table-map';

const VIEW_KEY = 'xaska.floor.view';

/** Respaldo: cada cuánto se actualiza el salón si no hay conexión en tiempo real (Fase 12b-4). */
const REFRESH_MS = 15_000;

/**
 * Mesas (Fase 12b-2, decisión 269): el salón de la sucursal en baldosas por zona. Libre: toca para abrir la cuenta;
 * ocupada: total, tiempo y personas, toca para verla. Para llevar va como una zona más, con su baldosa para abrir un
 * pedido (decisión 400); abajo, las cuentas sin mesa y los domicilios abiertos.
 */
@Component({
  selector: 'app-floor',
  imports: [FormsModule, RouterLink, ButtonComponent, ButtonLinkComponent, AppInputDirective, SkeletonComponent, PageHeaderComponent, LiveReplacedComponent,
    FormDialogComponent, EmptyStateComponent, XIconComponent, TablePlanComponent, CountStepperComponent],
  template: `
    <app-page-header title="Mesas" description="Toca una mesa libre para abrir su cuenta o una ocupada para pedir y cobrar.">
      <!-- Decisión 369: cuenta a nombre de alguien que no está en una mesa (bares, barra, gente de pie). -->
      <app-button label="Cuenta sin mesa" icon="pi pi-user-plus" (clicked)="openOther('NAMED')" />
      <app-button label="Domicilio" icon="pi pi-send" severity="secondary" [outlined]="true" (clicked)="openOther('DELIVERY')" />
      @if (canManage()) {
        <a appButton routerLink="/app/mesas/configurar" label="Configurar" icon="pi pi-cog" severity="secondary"
           [text]="true"></a>
      }
    </app-page-header>

    <app-live-replaced />

    @if (floor(); as f) {
      @if (f.branches.length > 1) {
        <label class="flex items-center gap-2 text-sm mb-4">
          <span class="font-semibold">Sucursal</span>
          <select class="border rounded-[10px] px-3 min-h-11" [ngModel]="f.branchId" (ngModelChange)="changeBranch($event)">
            @for (b of f.branches; track b.id) {
              <option [value]="b.id">{{ b.name }}</option>
            }
          </select>
        </label>
      }

      @if (f.zones.length > 0) {
        <nav class="flex flex-wrap gap-2 pb-3" aria-label="Zonas">
          <button type="button" class="chip" [attr.aria-pressed]="zone() === null" (click)="zone.set(null)">Todas</button>
          @if (f.zones.length > 1) {
            @for (z of f.zones; track z.id) {
              <button type="button" class="chip" [attr.aria-pressed]="zone() === z.id" (click)="zone.set(z.id)">{{ z.name }}</button>
            }
          }
          <!-- Decisión 400: para llevar es una zona más del salón. -->
          <button type="button" class="chip" [attr.aria-pressed]="zone() === TAKEAWAY" (click)="zone.set(TAKEAWAY)">
            Para llevar{{ split().takeaway.length ? ' (' + split().takeaway.length + ')' : '' }}</button>
        </nav>
      }

      @if (f.zones.length === 0) {
        <app-empty-state icon="pi pi-table" title="Aún no tienes mesas"
                         [message]="canManage() ? 'Crea tus zonas (Salón, Terraza) y sus mesas para empezar.' : 'Pide al administrador que configure las mesas.'"
                         [actionLabel]="canManage() ? 'Configurar mesas' : null" (action)="router.navigate(['/app/mesas/configurar'])" />
      }

      @if (f.zones.length > 0) {
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <ul class="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Colores de las mesas">
            @for (m of states; track m.state) {
              <li class="flex items-center gap-1.5" [title]="m.hint"><span class="dot" [attr.data-state]="m.state"></span>{{ m.label }}</li>
            }
          </ul>
          <div class="flex gap-1" role="group" aria-label="Cómo ver el salón">
            <button type="button" class="chip" [attr.aria-pressed]="view() === 'plan'" (click)="setView('plan')">
              <i class="pi pi-map mr-2" aria-hidden="true"></i>Plano</button>
            <button type="button" class="chip" [attr.aria-pressed]="view() === 'list'" (click)="setView('list')">
              <i class="pi pi-th-large mr-2" aria-hidden="true"></i>Lista</button>
          </div>
        </div>
      }

      @for (z of shownZones(); track z.id) {
        <section class="mb-6" [attr.aria-labelledby]="'zone-' + z.id">
          <h2 [id]="'zone-' + z.id" class="text-base font-bold tracking-tight mb-3">
            {{ z.name }} <span class="text-sm font-normal text-muted">· {{ busy(z.tables) }} de {{ z.tables.length }} ocupadas</span>
            @if (z.cashRegister; as cr) {
              <span class="text-sm font-normal text-muted">· se cobra en {{ cr.name }}{{ cr.open ? '' : ' (cerrada)' }}</span>
            }
          </h2>
          @if (view() === 'plan') {
            <app-table-plan [tables]="z.tables" [zoneName]="z.name" [now]="clock()" (pick)="pickTable($event)" />
          } @else {
          <ul class="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" [attr.aria-label]="'Mesas de ' + z.name">
            @for (t of z.tables; track t.id) {
              <li>
                @if (t.tab; as tab) {
                  <a [routerLink]="['/app/mesas/cuenta', tab.id]" class="table-tile table-tile--busy" [attr.data-state]="tab.state"
                     [attr.aria-label]="'Mesa ' + t.name + ', ocupada, ' + cop(tab.total) + ', ' + since(tab.openedAt) + (tab.ready ? ', con platos listos para llevar' : '')">
                    <span class="flex items-start justify-between gap-2">
                      <span class="text-2xl font-extrabold tracking-tight">{{ t.name }}</span>
                      <span class="pill">{{ tab.state === 'READY' ? (tab.ready === 1 ? '1 lista' : tab.ready + ' listas') : label(tab.state) }}</span>
                    </span>
                    <span>
                      <span class="block text-lg font-extrabold tabular-nums">{{ cop(tab.total) }}</span>
                      <span class="block text-xs">{{ since(tab.openedAt) }} · {{ tab.guests ? tab.guests + ' pers. · ' : '' }}{{ tab.items }} prod.</span>
                    </span>
                  </a>
                } @else {
                  <button type="button" class="table-tile" data-state="FREE" (click)="askOpen(t)"
                          [attr.aria-label]="'Mesa ' + t.name + ', libre. Abrir cuenta'">
                    <span class="text-2xl font-extrabold tracking-tight">{{ t.name }}</span>
                    <span class="text-xs text-muted">Libre{{ t.seats ? ' · ' + t.seats + ' puestos' : '' }}</span>
                  </button>
                }
              </li>
            }
          </ul>
          }
        </section>
      }

      <!-- Decisión 400: los pedidos para llevar van con las mesas, como una mesa más; se abren desde su baldosa. -->
      @if (zone() === null || zone() === TAKEAWAY) {
        <section class="mb-6" aria-labelledby="takeaway-title">
          <h2 id="takeaway-title" class="text-base font-bold tracking-tight mb-3">
            Para llevar <span class="text-sm font-normal text-muted">· {{ split().takeaway.length === 1 ? '1 pedido abierto' : split().takeaway.length + ' pedidos abiertos' }}</span>
          </h2>
          <ul class="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" aria-label="Pedidos para llevar">
            <li>
              <button type="button" class="table-tile" data-state="FREE" (click)="openOther('TAKEAWAY')" aria-label="Nuevo pedido para llevar">
                <app-xicon name="takeaway" [size]="30" />
                <span>
                  <span class="block text-lg font-extrabold tracking-tight">+ Para llevar</span>
                  <span class="block text-xs text-muted">Nuevo pedido</span>
                </span>
              </button>
            </li>
            @for (o of split().takeaway; track o.id) {
              <li>
                <a [routerLink]="['/app/mesas/cuenta', o.id]" class="table-tile table-tile--busy" [attr.data-state]="o.state"
                   [attr.aria-label]="'Para llevar ' + takeawayName(o) + ', ' + cop(o.total) + ', ' + since(o.openedAt) + (o.ready ? ', con platos listos' : '')">
                  <span class="flex items-start justify-between gap-2">
                    <span class="text-xl font-extrabold tracking-tight truncate">{{ takeawayName(o) }}</span>
                    <span class="pill">{{ o.state === 'READY' ? (o.ready === 1 ? '1 lista' : o.ready + ' listas') : label(o.state) }}</span>
                  </span>
                  <span>
                    <span class="block text-lg font-extrabold tabular-nums">{{ cop(o.total) }}</span>
                    <span class="block text-xs">{{ since(o.openedAt) }} · {{ o.items }} prod.</span>
                  </span>
                </a>
              </li>
            }
          </ul>
        </section>
      }

      @if (split().rest.length > 0 && zone() !== TAKEAWAY) {
        <section aria-labelledby="others-title">
          <h2 id="others-title" class="text-base font-bold tracking-tight mb-3">Cuentas sin mesa y domicilios</h2>
          <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            @for (o of split().rest; track o.id) {
              <li>
                <a [routerLink]="['/app/mesas/cuenta', o.id]" class="card p-4 flex items-center gap-3 hover:border-brand">
                  <app-xicon [name]="glyph(o.kind)" [size]="30" />
                  <span class="min-w-0 flex-1">
                    <span class="block font-bold truncate">{{ o.label }}</span>
                    <span class="block text-xs text-muted">{{ since(o.openedAt) }} · {{ o.items }} prod.{{ o.ready ? ' · Lista' : '' }}</span>
                  </span>
                  <span class="font-extrabold tabular-nums">{{ cop(o.total) }}</span>
                </a>
              </li>
            }
          </ul>
        </section>
      }
    } @else {
      <div class="grid gap-3 grid-cols-2 sm:grid-cols-4" aria-busy="true">
        @for (i of [0, 1, 2, 3, 4, 5, 6, 7]; track i) {
          <app-skeleton height="7rem" borderRadius="1.25rem" />
        }
      </div>
    }

    <app-form-dialog [(visible)]="openDialog" [header]="openTitle()" width="26rem" autofocus="desktop" submitLabel="Abrir cuenta"
                     submitIcon="pi pi-check" [dirty]="false" [invalidMessage]="openProblem()" [save]="openRequest"
                     [successMessage]="null" (saved)="opened($event)">
      @if (openKind() === 'TABLE') {
        <div class="flex flex-col items-center gap-2">
          <span class="text-sm font-semibold">Personas</span>
          <app-count-stepper [(value)]="guests" />
        </div>
      } @else {
        <div class="flex flex-col gap-1">
          <label for="customer-name" class="text-sm font-semibold">{{ openKind() === 'NAMED' ? '¿A nombre de quién?' : 'Nombre del cliente' }}
            @if (openKind() === 'TAKEAWAY') { <span class="font-normal text-muted">(opcional)</span> }</label>
          <input appInput id="customer-name" maxlength="120" [(ngModel)]="customerName"
                 [placeholder]="openKind() === 'NAMED' ? 'Ej.: Juan, camisa azul' : ''" />
          @if (openKind() === 'NAMED') {
            <small class="text-muted">Algo para reconocerlo: su nombre y dónde está o qué lleva puesto.</small>
          }
        </div>
        @if (openKind() === 'DELIVERY') {
          <div class="flex flex-col gap-1">
            <label for="phone" class="text-sm font-semibold">Teléfono</label>
            <input appInput id="phone" maxlength="30" inputmode="tel" [(ngModel)]="phone" />
          </div>
          <div class="flex flex-col gap-1">
            <label for="address" class="text-sm font-semibold">Dirección</label>
            <input appInput id="address" maxlength="200" [(ngModel)]="address" />
          </div>
        }
      }
    </app-form-dialog>
  `,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      min-height: 2.75rem;
      padding: 0 1rem;
      border-radius: 9999px;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      font-size: 0.875rem;
      font-weight: 600;
    }
    .chip[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--brand-contrast); }
    .table-tile {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.75rem;
      width: 100%;
      min-height: 7rem;
      padding: 0.875rem 1rem;
      border-radius: 1.25rem;
      border: 2px dashed var(--field-border);
      background: var(--surface);
      color: var(--text);
      text-align: left;
      text-decoration: none;
      transition: border-color 150ms, transform 100ms;
    }
    .table-tile:hover { border-color: var(--brand); }
    .table-tile:active { transform: scale(0.98); }
    .table-tile--busy {
      border: 2px solid var(--brand);
      background: var(--brand-soft);
      color: var(--brand-soft-text);
    }
    .table-tile[data-state='FREE'] { border: 2px dashed var(--table-free-border); background: var(--table-free-bg); color: var(--table-free-text); }
    .table-tile[data-state='ORDERING'] { border-color: var(--table-ordering-border); background: var(--table-ordering-bg); color: var(--table-ordering-text); }
    .table-tile[data-state='KITCHEN'] { border-color: var(--table-kitchen-border); background: var(--table-kitchen-bg); color: var(--table-kitchen-text); }
    .table-tile[data-state='READY'] { border-color: var(--table-ready-border); background: var(--table-ready-bg); color: var(--table-ready-text); }
    .table-tile[data-state='EATING'] { border-color: var(--table-eating-border); background: var(--table-eating-bg); color: var(--table-eating-text); }
    .table-tile[data-state='BILL'] { border-color: var(--table-bill-border); background: var(--table-bill-bg); color: var(--table-bill-text); }
    .dot { width: 0.75rem; height: 0.75rem; border-radius: 9999px; border: 2px solid var(--table-free-border); background: var(--table-free-bg); }
    .dot[data-state='ORDERING'] { border-color: var(--table-ordering-border); background: var(--table-ordering-bg); }
    .dot[data-state='KITCHEN'] { border-color: var(--table-kitchen-border); background: var(--table-kitchen-bg); }
    .dot[data-state='READY'] { border-color: var(--table-ready-border); background: var(--table-ready-bg); }
    .dot[data-state='EATING'] { border-color: var(--table-eating-border); background: var(--table-eating-bg); }
    .dot[data-state='BILL'] { border-color: var(--table-bill-border); background: var(--table-bill-bg); }
    .pill {
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      font-weight: 700;
      background: var(--surface);
      color: var(--text);
    }
    .pill--ready { background: var(--success-soft); color: var(--success-soft-text); border: 1px solid var(--success); }
  `,
})
export class FloorComponent implements OnInit {
  private readonly api = inject(DiningApi);
  protected readonly router = inject(Router);

  protected readonly canManage = permissionFlag('tables:manage');
  protected readonly floor = signal<Floor | null>(null);
  protected readonly zone = signal<string | null>(null);
  protected readonly shownZones = computed(() => {
    const f = this.floor();
    const z = this.zone();
    return f ? f.zones.filter((x) => z === null || x.id === z) : [];
  });
  protected readonly cop = formatCop;
  protected readonly glyph = kindGlyph;
  protected readonly takeawayName = takeawayName;
  /** Valor del filtro de zonas que muestra solo los para llevar (decisión 400). */
  protected readonly TAKEAWAY = 'TAKEAWAY';
  protected readonly split = computed(() => splitOthers(this.floor()?.others ?? []));
  protected readonly states = MAP_STATES;
  protected readonly label = (state: MapState) => stateLabel(state);
  /** Plano o lista (decisión 284); se recuerda en este equipo. */
  protected readonly view = signal<'plan' | 'list'>(readView());
  protected readonly clock = signal(new Date());

  protected openDialog = false;
  protected readonly openKind = signal<TabKind>('TABLE');
  private readonly openTable = signal<FloorTable | null>(null);
  protected guests: number | null = null;
  protected customerName = '';
  protected phone = '';
  protected address = '';
  private branchId: string | null = null;
  private now = new Date();

  constructor() {
    // Al instante con los avisos en tiempo real (Fase 12b-4); sin conexión, cada 15 s.
    liveRefresh({ when: (e) => e.type === 'TAB_CHANGED' || e.type === 'TICKET_STATUS', load: () => this.load(),
      fallbackMs: REFRESH_MS });
  }

  ngOnInit(): void {
    this.load();
  }

  /** Al volver a la pestaña o a la app, el salón se pone al día. */
  @HostListener('window:focus')
  protected load(): void {
    this.api.floor(this.branchId).subscribe({
      next: (f) => {
        this.now = new Date();
        this.clock.set(this.now);
        this.branchId = f.branchId;
        this.floor.set(f);
        if (this.zone() && this.zone() !== this.TAKEAWAY && !f.zones.some((z) => z.id === this.zone())) {
          this.zone.set(null);
        }
      },
      error: () => this.floor.update((f) => f ?? { branchId: '', branches: [], zones: [], others: [] }),
    });
  }

  protected setView(view: 'plan' | 'list'): void {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Sin almacenamiento (modo privado): solo para esta visita.
    }
  }

  /** Mesa tocada en el plano: libre abre la cuenta; ocupada va a su cuenta. */
  protected pickTable(table: FloorTable): void {
    if (table.tab) {
      void this.router.navigate(['/app/mesas/cuenta', table.tab.id]);
    } else {
      this.askOpen(table);
    }
  }

  protected changeBranch(id: string): void {
    this.branchId = id;
    this.zone.set(null);
    this.load();
  }

  protected busy(tables: FloorTable[]): number {
    return tables.filter((t) => t.tab !== null).length;
  }

  protected since(openedAt: string): string {
    return openFor(openedAt, this.now);
  }

  protected openTitle(): string {
    const t = this.openTable();
    const kind = this.openKind();
    return kind === 'TABLE' ? `Abrir mesa ${t?.name ?? ''}` : kind === 'TAKEAWAY' ? 'Para llevar'
      : kind === 'NAMED' ? 'Cuenta sin mesa' : 'Domicilio';
  }

  protected askOpen(table: FloorTable): void {
    this.openKind.set('TABLE');
    this.openTable.set(table);
    this.guests = 2;
    this.openDialog = true;
  }

  protected openOther(kind: TabKind): void {
    this.openKind.set(kind);
    this.openTable.set(null);
    this.customerName = '';
    this.phone = '';
    this.address = '';
    this.openDialog = true;
  }

  protected openProblem(): string | null {
    if (this.openKind() === 'DELIVERY' && !this.address.trim()) {
      return 'Escribe la dirección del domicilio.';
    }
    if (this.openKind() === 'NAMED' && !this.customerName.trim()) {
      return 'Escribe a nombre de quién es la cuenta.';
    }
    if (this.guests !== null && !(this.guests >= 1 && this.guests <= 99)) {
      return 'Las personas van de 1 a 99.';
    }
    return null;
  }

  protected readonly openRequest = (): Observable<Tab> => {
    const kind = this.openKind();
    return this.api.open(kind === 'TABLE'
      ? { kind, tableId: this.openTable()?.id ?? null, guests: this.guests || null }
      : { kind, branchId: this.branchId, customerName: this.customerName.trim() || null, phone: this.phone.trim() || null,
        address: this.address.trim() || null });
  };

  protected opened(tab: unknown): void {
    void this.router.navigate(['/app/mesas/cuenta', (tab as Tab).id]);
  }
}

function readView(): 'plan' | 'list' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'plan';
  } catch {
    return 'plan';
  }
}
