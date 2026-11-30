import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { PriceList } from '../../core/api/api.models';
import { CatalogApi } from '../../core/api/catalog.api';
import { OrganizationApi } from '../../core/api/organization.api';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { printReceipt } from '../../shared/receipt/receipt-prefs';
import { ButtonComponent } from '../../shared/ui/button.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { PriceBook, groupByCategory } from './price-book';
import { PriceBookDocumentComponent } from './price-book-document.component';

/**
 * Lista de precios para imprimir (decisión 383). En el pueblo se va la luz, a veces por días: con la lista impresa
 * en el mostrador se sigue cobrando con calculadora y cuaderno. Se elige otra lista (mayorista) para una segunda
 * columna, la sede (solo lo que vende) y si van los códigos.
 */
@Component({
  selector: 'app-price-book',
  imports: [PageHeaderComponent, ButtonComponent, SkeletonComponent, PriceBookDocumentComponent],
  template: `
    <app-page-header title="Lista de precios para imprimir"
                     description="Tus precios en papel, por categoría, para seguir vendiendo cuando se va la luz o el internet." />

    <section class="card p-4 max-w-5xl flex flex-col gap-3">
      <div class="flex flex-wrap items-end gap-3">
        @if (lists().length > 0) {
          <label class="flex flex-col gap-1 text-sm">
            <span class="font-semibold">Segunda columna</span>
            <select class="min-h-11 rounded-lg border border-line bg-surface px-3" [value]="listId() ?? ''"
                    (change)="setList($any($event.target).value)">
              <option value="">Solo el precio general</option>
              @for (l of lists(); track l.id) {
                <option [value]="l.id">{{ l.name }}</option>
              }
            </select>
          </label>
        }
        @if (branches().length > 1) {
          <label class="flex flex-col gap-1 text-sm">
            <span class="font-semibold">Sede</span>
            <select class="min-h-11 rounded-lg border border-line bg-surface px-3" [value]="branchId() ?? ''"
                    (change)="setBranch($any($event.target).value)">
              <option value="">Todos los productos</option>
              @for (b of branches(); track b.id) {
                <option [value]="b.id">Lo que vende {{ b.name }}</option>
              }
            </select>
          </label>
        }
        <label class="flex items-center gap-2 text-sm min-h-11">
          <input type="checkbox" class="size-4" [checked]="showCodes()" (change)="showCodes.set($any($event.target).checked)" />
          Con códigos
        </label>
        <label class="flex flex-col gap-1 text-sm grow min-w-48">
          <span class="font-semibold">Buscar</span>
          <input class="min-h-11 rounded-lg border border-line bg-surface px-3" type="search" placeholder="Nombre o código"
                 [value]="search()" (input)="search.set($any($event.target).value)" />
        </label>
        <app-button label="Imprimir" icon="pi pi-print" [disabled]="!book() || count() === 0" (clicked)="print()" />
      </div>
      <p class="text-sm text-muted">Sale en hoja carta a dos columnas, con la fecha y la hora en que la imprimes. Guárdala
        en el mostrador y vuelve a imprimirla cuando cambies precios. También puedes guardarla como PDF en el celular.</p>
    </section>

    <section class="mt-4 max-w-5xl">
      @if (loading()) {
        <app-skeleton height="24rem" />
      } @else if (book(); as b) {
        @if (count() === 0) {
          <p class="card p-6 text-center text-muted">No hay productos activos{{ search() ? ' con esa búsqueda' : '' }}.</p>
        } @else {
          <div class="preview card overflow-auto p-2">
            <app-price-book-document [groups]="groups()" [listName]="b.listName" [businessName]="businessName()"
                                     [branchName]="branchName()" [showCodes]="showCodes()" [printedAt]="now()" />
          </div>
        }
      }
    </section>

    @if (book(); as b) {
      <app-price-book-document class="receipt-print-root price-book-root" [groups]="groups()" [listName]="b.listName"
                               [businessName]="businessName()" [branchName]="branchName()" [showCodes]="showCodes()"
                               [printedAt]="now()" />
    }
  `,
  styles: `
    .preview { background: var(--surface-alt); }
  `,
})
export class PriceBookComponent implements OnInit {
  private readonly catalog = inject(CatalogApi);
  private readonly organization = inject(OrganizationApi);
  private readonly auth = inject(AuthService);

  protected readonly lists = signal<PriceList[]>([]);
  protected readonly branches = signal<{ id: string; name: string }[]>([]);
  protected readonly listId = signal<string | null>(null);
  protected readonly branchId = signal<string | null>(null);
  protected readonly showCodes = signal(true);
  protected readonly search = signal('');
  protected readonly book = signal<PriceBook | null>(null);
  protected readonly loading = signal(true);
  protected readonly now = signal(new Date());

  protected readonly groups = computed(() => groupByCategory(this.book()?.rows ?? [], this.search()));
  protected readonly count = computed(() => this.groups().reduce((n, g) => n + g.rows.length, 0));
  protected readonly branchName = computed(() => {
    const id = this.branchId();
    return id ? (this.branches().find((b) => b.id === id)?.name ?? null) : null;
  });

  ngOnInit(): void {
    this.catalog.priceLists().subscribe({
      next: (lists) => this.lists.set(lists.filter((l) => l.active && !l.defaultList)),
      error: () => undefined,
    });
    this.organization.branches({ page: 0, size: 100 }).subscribe({
      next: (page) => this.branches.set(page.content.filter((b) => b.active).map((b) => ({ id: b.id, name: b.name }))),
      error: () => undefined,
    });
    this.load();
  }

  protected businessName(): string {
    return this.auth.currentTenant()?.tradeName ?? '';
  }

  protected setList(value: string): void {
    this.listId.set(value || null);
    this.load();
  }

  protected setBranch(value: string): void {
    this.branchId.set(value || null);
    this.load();
  }

  protected print(): void {
    this.now.set(new Date());
    printReceipt('.price-book-root');
  }

  private load(): void {
    this.loading.set(true);
    this.catalog.priceBook(this.listId(), this.branchId()).subscribe({
      next: (book) => {
        this.book.set(book);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
