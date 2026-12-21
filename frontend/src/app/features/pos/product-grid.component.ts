import { Component, DestroyRef, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { Category, PageResponse, Product, ProductModelRow } from '../../core/api/api.models';
import { CatalogApi } from '../../core/api/catalog.api';
import { OfflineCatalogService } from '../../core/offline/offline-catalog.service';
import { OfflineSalesService, isNetworkError } from '../../core/offline/offline-sales.service';
import { formatCop } from '../../shared/money';
import { stockLabel } from './pos-labels';
import { GridCard, firstName, gridCards, initial, matchesTerm, sortedCategories } from './pos-cards';

/** Pestaña de la cuadrícula: favoritos, todos o una categoría (por id). */
export type GridTab = 'favorites' | 'all' | string;

const PAGE_SIZE = 48;
/** Pausa entre teclas antes de buscar (decisión 384). */
const SEARCH_DELAY_MS = 250;

const EMPTY_MODELS: PageResponse<ProductModelRow> = { content: [], page: 0, size: PAGE_SIZE, totalElements: 0, totalPages: 0 };

/**
 * Cuadrícula táctil de productos del POS: pestañas Favoritos / Todos / categorías y tarjetas grandes con nombre,
 * precio de lista y existencia. Tocar una tarjeta la agrega (el precio real lo calcula el servidor para el
 * cliente de la venta); la estrella la marca como favorita en este equipo. Un producto con tallas (fase 8d) es una
 * sola tarjeta: tocarla pide la talla ({@code pickModel}).
 */
@Component({
  selector: 'app-product-grid',
  imports: [SkeletonComponent],
  template: `
    <!-- Decisión 400: en vez de una fila larga que toca deslizar, un botón abre todas las categorías en orden. -->
    <!-- Decisión 402: en Ajustes se puede volver a la fila que se desliza de lado (categoryPanel = false). -->
    <nav class="flex gap-2 pb-2 shrink-0" [class.flex-wrap]="categoryPanel()" [class.chips]="!categoryPanel()"
         aria-label="Categorías de productos">
      <button type="button" class="chip" [attr.aria-pressed]="!searching() && tab() === 'favorites'" (click)="select('favorites')">
        <i class="pi pi-star-fill text-xs" aria-hidden="true"></i>Favoritos
      </button>
      @if (onlyCategories() === null) {
        <button type="button" class="chip" [attr.aria-pressed]="!searching() && tab() === 'all'" (click)="select('all')">Todos</button>
      }
      @if (!categoryPanel()) {
        @for (c of visibleCategories(); track c.id) {
          <button type="button" class="chip" [attr.aria-pressed]="!searching() && tab() === c.id" (click)="select(c.id)">{{ c.name }}</button>
        }
      } @else if (visibleCategories().length > 0) {
        <button type="button" class="chip" [attr.aria-pressed]="!searching() && !!currentCategory()"
                [attr.aria-expanded]="categoriesOpen()" aria-controls="all-categories" (click)="categoriesOpen.set(!categoriesOpen())">
          <i class="pi pi-th-large text-xs" aria-hidden="true"></i>{{ currentCategory()?.name ?? 'Todas las categorías' }}
          <i class="pi text-xs" [class.pi-chevron-down]="!categoriesOpen()" [class.pi-chevron-up]="categoriesOpen()" aria-hidden="true"></i>
        </button>
      }
    </nav>
    @if (categoryPanel() && categoriesOpen()) {
      <div id="all-categories" class="category-panel shrink-0 mb-2" role="group" aria-label="Todas las categorías">
        @for (c of visibleCategories(); track c.id) {
          <button type="button" class="chip chip--cell" [attr.aria-pressed]="!searching() && tab() === c.id"
                  (click)="select(c.id); categoriesOpen.set(false)">{{ c.name }}</button>
        }
      </div>
    }

    @if (searching(); as term) {
      <p class="text-sm text-muted pb-2 shrink-0" role="status">Productos con "{{ term }}" · toca el que es o pulsa Enter</p>
    }
    <div class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden" [attr.aria-busy]="loading()">
      @if (loading() && cards().length === 0) {
        <div class="cards gap-2" aria-hidden="true">
          @for (i of placeholders; track i) {
            <app-skeleton height="7.5rem" borderRadius="1.25rem" />
          }
        </div>
      } @else if (cards().length === 0) {
        <div class="h-full min-h-32 flex flex-col items-center justify-center gap-2 text-center text-muted p-4">
          <i class="pi text-2xl" [class.pi-star]="tab() === 'favorites' && !searching()"
             [class.pi-box]="tab() !== 'favorites' || searching()"
             aria-hidden="true"></i>
          @if (searching(); as term) {
            <p class="font-medium text-fg">No hay productos con "{{ term }}"</p>
            <p class="text-sm max-w-xs">Revisa cómo está escrito o busca por otra palabra.</p>
          } @else if (tab() === 'favorites') {
            <p class="font-medium text-fg">Aún no tienes favoritos</p>
            <p class="text-sm max-w-xs">En "Todos", toca la estrella de los productos que más vendes para tenerlos aquí.</p>
          } @else {
            <p class="font-medium text-fg">No hay productos activos en esta categoría</p>
          }
        </div>
      } @else {
        <ul class="cards gap-3" aria-label="Lista de productos">
          @for (card of cards(); track card.kind + card.id) {
            @if (card.kind === 'model') {
              @let m = card.model;
              <li>
                <button type="button" class="product-card" [disabled]="disabled()"
                        [attr.aria-label]="'Elegir talla de ' + m.name + ', ' + cop(m.salePrice)"
                        (click)="pickModel.emit(m)">
                  <span class="mono" aria-hidden="true">{{ initial(m.name) }}</span>
                  <span class="font-semibold leading-snug line-clamp-2">{{ m.name }}</span>
                  <span class="mt-auto flex flex-wrap items-end justify-between gap-1 w-full">
                    <span class="price">{{ cop(m.salePrice) }}</span>
                    <span class="whitespace-nowrap text-xs font-semibold rounded-full px-2 py-0.5 bg-brand-soft text-brand-soft-fg inline-flex items-center gap-1">
                      <i class="pi pi-th-large text-xs" aria-hidden="true"></i>Elegir talla
                    </span>
                  </span>
                </button>
              </li>
            } @else {
              @let p = card.product;
              @let badge = stockText(p);
              <li class="relative">
                <button type="button" class="product-card" [disabled]="disabled()" [class.opacity-60]="badge === 'Agotado'"
                        [attr.aria-label]="'Agregar ' + p.name + ', ' + priceText(p) + (badge ? ', ' + badge : '')"
                        (click)="pick.emit(p)">
                  <span class="mono" aria-hidden="true">{{ initial(p.name) }}</span>
                  <span class="font-semibold leading-snug line-clamp-2">{{ p.name }}</span>
                  <span class="mt-auto flex flex-wrap items-end justify-between gap-1 w-full">
                    <span class="price">{{ priceText(p) }}</span>
                    @if (badge) {
                      <span class="whitespace-nowrap text-xs font-semibold rounded-full px-2 py-0.5"
                            [class.bg-danger-soft]="badge === 'Agotado'" [class.text-danger-soft-fg]="badge === 'Agotado'"
                            [class.bg-surface-alt]="badge !== 'Agotado'" [class.text-muted]="badge !== 'Agotado'">
                        {{ badge }}
                      </span>
                    }
                  </span>
                </button>
                <button type="button" class="star" [attr.aria-pressed]="isFavorite(p.id)"
                        [attr.aria-label]="(isFavorite(p.id) ? 'Quitar de favoritos: ' : 'Agregar a favoritos: ') + p.name"
                        (click)="favoriteToggle.emit(p)">
                  <i class="pi" [class.pi-star-fill]="isFavorite(p.id)" [class.text-warning]="isFavorite(p.id)"
                     [class.pi-star]="!isFavorite(p.id)" aria-hidden="true"></i>
                </button>
              </li>
            }
          }
        </ul>
        @if (hasMore()) {
          <div class="flex justify-center py-3">
            <button type="button" class="chip" [disabled]="loading()" (click)="loadMore()">Ver más productos</button>
          </div>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    /*
     * Columnas según el espacio que de verdad tiene la cuadrícula, no el ancho de la pantalla (decisión 376): en una
     * tablet de 800 px el carrito ocupa 22 rem y con tres columnas el precio se partía ("$" arriba y "11.000" abajo).
     * Cada tarjeta mide al menos 10 rem, y siempre caben dos.
     */
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(10rem, calc(50% - 0.375rem)), 1fr));
    }
    /* Fila de categorías como antes (decisión 402): se desliza de lado con una barra delgada. */
    .chips {
      overflow-x: auto;
      scrollbar-width: thin;
    }
    /* Todas las categorías en orden, en cuadrícula (decisión 400); si son muchas, el panel se desplaza hacia abajo. */
    .category-panel {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
      gap: 0.5rem;
      max-height: 40vh;
      overflow-y: auto;
      padding: 0.5rem;
      border-radius: 1rem;
      border: 1px solid var(--surface-border);
      background: var(--surface-alt);
    }
    .chip--cell {
      justify-content: center;
      white-space: normal;
      text-align: center;
      line-height: 1.2;
      border-radius: 0.875rem;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      flex-shrink: 0;
      min-height: 2.75rem;
      padding: 0 1rem;
      border-radius: 9999px;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      font-size: 0.875rem;
      font-weight: 500;
      white-space: nowrap;
    }
    .chip[aria-pressed='true'] {
      background: var(--brand);
      border-color: var(--brand);
      color: var(--brand-contrast);
    }
    .chip:disabled {
      opacity: 0.6;
    }
    /* Baldosa de producto (identidad parte 3): inicial en color de marca, nombre y precio grande. */
    .product-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.375rem;
      width: 100%;
      height: 100%;
      min-height: 7.5rem;
      padding: 0.75rem 0.875rem;
      text-align: left;
      border-radius: 1.25rem;
      border: 1px solid var(--surface-border);
      background: var(--surface);
      box-shadow: var(--elevation-card);
      transition: border-color 0.15s, transform var(--ui-release-duration) var(--ui-release);
    }
    .product-card:hover:not(:disabled) {
      border-color: var(--brand);
    }
    /* Dirección Orgánica (decisión 341): se hunde al tocarla y suelta con rebote, como los botones. */
    .product-card:active:not(:disabled) {
      transform: var(--ui-press);
      transition-duration: 0.15s, 60ms;
    }
    .product-card:disabled {
      cursor: not-allowed;
    }
    .mono {
      width: 2rem;
      height: 2rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 0.75rem;
      background: var(--brand-soft);
      color: var(--brand-soft-text);
      font-weight: 800;
      font-size: 0.9375rem;
    }
    .price {
      white-space: nowrap;
      font-size: 1.125rem;
      font-weight: 800;
      letter-spacing: -0.01em;
      font-variant-numeric: tabular-nums;
    }
    .star {
      position: absolute;
      top: 0;
      right: 0;
      width: 2.75rem;
      height: 2.75rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 1.25rem;
      color: var(--text-muted);
    }
    .star:hover {
      color: var(--text);
    }
  `,
})
export class ProductGridComponent implements OnInit {
  private readonly catalog = inject(CatalogApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly offlineSales = inject(OfflineSalesService);
  private readonly offlineCatalog = inject(OfflineCatalogService);
  /**
   * Sin internet (decisión 353) la cuadrícula y las categorías salen de la copia del catálogo que guarda Vender, como
   * el lector y la búsqueda. Al volver la conexión se recarga desde el servidor.
   */
  protected readonly offline = computed(() => this.offlineSales.offline() && this.offlineCatalog.ready());
  private readonly serverCategories = signal<Category[]>([]);

  /** Ids de los favoritos, en orden. */
  readonly favoriteIds = input<readonly string[]>([]);
  /** Existencia por producto en la sucursal de la caja (unidad base); sin dato, no se muestra. */
  readonly stock = input<ReadonlyMap<string, number>>(new Map());
  readonly disabled = input(false);
  /**
   * Solo estas categorías (una carta por piso, decisión 294); null = todas. Con una carta elegida no hay "Todos": se
   * abre en su primera categoría.
   */
  readonly onlyCategories = input<readonly string[] | null>(null);
  /**
   * Vender de una sucursal que no vende todo (decisión 378): los favoritos de otras categorías tampoco salen. En
   * Mesas la carta no esconde favoritos.
   */
  readonly restrictFavorites = input(false);
  /**
   * Lo que se escribe en el campo de Vender (decisión 384): con letras, la cuadrícula muestra los productos de todas
   * las categorías que coinciden con el nombre, el SKU o el código. Vacío, vuelve a la pestaña elegida.
   */
  readonly search = input('');
  readonly pick = output<Product>();
  /** Un modelo con tallas: el POS pregunta cuál. */
  readonly pickModel = output<ProductModelRow>();
  readonly favoriteToggle = output<Product>();

  protected readonly cop = formatCop;
  protected readonly initial = initial;
  protected readonly placeholders = [0, 1, 2, 3, 4, 5, 6, 7];
  protected readonly categories = computed(() =>
    (this.offline() ? this.offlineCatalog.gridCategories() : this.serverCategories()));
  /** Categorías con el botón "Todas las categorías" (por defecto) o en una fila deslizable (decisión 402). */
  readonly categoryPanel = input(true);
  protected readonly visibleCategories = computed(() => {
    const only = this.onlyCategories();
    const shown = only === null ? this.categories() : this.categories().filter((c) => only.includes(c.id));
    // En la fila de antes (decisión 402) van en el orden de siempre; con el botón, en orden alfabético (decisión 400).
    return this.categoryPanel() ? sortedCategories(shown) : shown;
  });
  /** Panel con todas las categorías (decisión 400). */
  protected readonly categoriesOpen = signal(false);
  /** La categoría elegida, para nombrarla en el botón. */
  protected readonly currentCategory = computed(() => this.visibleCategories().find((c) => c.id === this.tab()) ?? null);
  protected readonly tab = signal<GridTab>('all');
  /** Término de la búsqueda cuyos resultados se muestran (null = la pestaña normal). */
  protected readonly searching = signal<string | null>(null);
  protected readonly loading = signal(false);
  private readonly loaded = signal<Product[]>([]);
  private readonly loadedModels = signal<ProductModelRow[]>([]);
  /** Último nombre cargado de cada fuente que aún tiene páginas (null = ya llegó todo). */
  private readonly moreProductsAfter = signal<string | null>(null);
  private readonly moreModelsAfter = signal<string | null>(null);
  private readonly favoriteProducts = signal<Product[]>([]);
  private page = 0;
  protected readonly hasMore = signal(false);
  private requestSeq = 0;

  /**
   * En Favoritos se respeta el orden guardado y desaparecen al quitarles la estrella sin recargar. En las demás
   * pestañas, productos y modelos con tallas van juntos por nombre.
   */
  protected readonly cards = computed<GridCard[]>(() => {
    if (this.searching() !== null || this.tab() !== 'favorites') {
      return gridCards(this.loaded(), this.loadedModels(),
        firstName([this.moreProductsAfter(), this.moreModelsAfter()]));
    }
    const byId = new Map(this.favoriteProducts().map((p) => [p.id, p]));
    const only = this.restrictFavorites() ? this.onlyCategories() : null;
    return this.favoriteIds().map((id) => byId.get(id)).filter((p): p is Product => p !== undefined)
      .filter((p) => only === null || (p.categoryId !== null && only.includes(p.categoryId)))
      .map((p) => ({ kind: 'product' as const, id: p.id, name: p.name, product: p }));
  });

  private readonly favoriteSet = computed(() => new Set(this.favoriteIds()));

  constructor() {
    // Decisión 384: al escribir un nombre se busca en todo el catálogo, con una pausa corta entre teclas.
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const term = this.search().trim();
      clearTimeout(timer);
      untracked(() => {
        if (!term) {
          if (this.searching() !== null) {
            this.searching.set(null);
            this.select(this.tab());
          }
          return;
        }
        timer = setTimeout(() => this.loadSearch(term), SEARCH_DELAY_MS);
      });
    });
    this.destroyRef.onDestroy(() => clearTimeout(timer));
    // Decisión 353: al quedarse sin internet o al volver, se recarga la pestaña abierta desde la copia o el servidor.
    let wasOffline: boolean | undefined;
    effect(() => {
      const now = this.offline();
      if (wasOffline !== undefined && now !== wasOffline) {
        untracked(() => this.select(this.tab()));
      }
      wasOffline = now;
    });
    // Al cambiar de carta: su primera categoría (o Favoritos si no tiene); sin carta, Todos. También cuando las
    // categorías llegan con una carta ya elegida.
    let lastOnly: string | undefined;
    let lastLoaded = false;
    effect(() => {
      const only = this.onlyCategories();
      const loaded = this.categories().length > 0;
      const key = only === null ? '*' : only.join(',');
      const changed = lastOnly !== undefined && key !== lastOnly;
      const arrived = loaded && !lastLoaded && only !== null;
      lastOnly = key;
      lastLoaded = loaded;
      if (!changed && !arrived) {
        return;
      }
      untracked(() => {
        const visible = this.visibleCategories();
        if (only === null) {
          this.select('all');
        } else if (visible.length > 0) {
          this.select(visible[0].id);
        } else {
          this.select('favorites');
        }
      });
    });
  }

  ngOnInit(): void {
    this.catalog.categories().pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this.serverCategories.set(list.filter((c) => c.active)), error: () => undefined });
    this.select(this.favoriteIds().length > 0 ? 'favorites' : 'all');
  }

  /**
   * Los productos que coinciden con lo escrito, cuando ya llegaron los resultados de ese mismo término; null mientras
   * se buscan (Vender decide qué hacer con Enter, decisión 384).
   */
  searchMatches(term: string): Product[] | null {
    if (this.loading() || this.searching() !== term.trim()) {
      return null;
    }
    return this.loaded();
  }

  select(tab: GridTab): void {
    this.searching.set(null);
    this.tab.set(tab);
    this.page = 0;
    this.hasMore.set(false);
    if (tab === 'favorites') {
      this.loadFavorites();
    } else {
      this.loaded.set([]);
      this.loadedModels.set([]);
      this.moreProductsAfter.set(null);
      this.moreModelsAfter.set(null);
      this.loadPage();
    }
  }

  loadMore(): void {
    this.page++;
    this.loadPage();
  }

  isFavorite(id: string): boolean {
    return this.favoriteSet().has(id);
  }

  /** Precio libre (decisión 253): el precio se escribe al vender. */
  protected priceText(product: Product): string {
    return product.openPrice ? 'Precio libre' : this.cop(product.salePrice);
  }

  protected stockText(product: Product): string | null {
    return product.trackInventory ? stockLabel(this.stock().get(product.id)) : null;
  }

  /** Sin internet: toda la pestaña de una vez desde la copia del catálogo (decisión 353). */
  private loadOffline(tab: GridTab): void {
    this.requestSeq++;
    if (tab === 'favorites') {
      const byId = new Map(this.offlineCatalog.gridProducts(null).map((p) => [p.id, p]));
      this.favoriteProducts.set(this.favoriteIds().map((id) => byId.get(id)).filter((p): p is Product => !!p));
    } else {
      this.loaded.set(this.offlineCatalog.gridProducts(tab === 'all' ? null : tab));
      this.loadedModels.set([]);
      this.moreProductsAfter.set(null);
      this.moreModelsAfter.set(null);
      this.hasMore.set(false);
    }
    this.loading.set(false);
  }

  private loadSearch(term: string): void {
    const seq = ++this.requestSeq;
    this.searching.set(term);
    this.hasMore.set(false);
    this.moreProductsAfter.set(null);
    this.moreModelsAfter.set(null);
    const only = this.onlyCategories();
    const sells = (categoryId: string | null): boolean =>
      only === null || (categoryId !== null && only.includes(categoryId));
    if (this.offline()) {
      this.loaded.set(this.offlineCatalog.gridProducts(null).filter((p) => sells(p.categoryId) && matchesTerm(p, term)));
      this.loadedModels.set([]);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loaded.set([]);
    this.loadedModels.set([]);
    const query = { page: 0, size: PAGE_SIZE, sort: 'name,asc', search: term };
    forkJoin({
      products: this.catalog.products({ ...query, includeVariants: false }),
      models: this.catalog.productModels(query).pipe(catchError(() => of(EMPTY_MODELS))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ products, models }) => {
          if (seq !== this.requestSeq) {
            return;
          }
          this.loaded.set(products.content.filter((p) => p.active && sells(p.categoryId)));
          // Los modelos con tallas no traen su categoría: con una carta o una sede que no vende todo, no salen aquí.
          this.loadedModels.set(only === null ? models.content.filter((m) => m.active) : []);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (seq !== this.requestSeq) {
            return;
          }
          this.loading.set(false);
          if (isNetworkError(error) && this.offlineCatalog.ready()) {
            this.offlineSales.noteNetworkError();
            this.loaded.set(this.offlineCatalog.gridProducts(null).filter((p) => sells(p.categoryId) && matchesTerm(p, term)));
          }
        },
      });
  }

  private loadPage(): void {
    const tab = this.tab();
    if (this.offline()) {
      this.loadOffline(tab);
      return;
    }
    const seq = ++this.requestSeq;
    this.loading.set(true);
    const categoryId = tab === 'all' ? undefined : tab;
    const query = { page: this.page, size: PAGE_SIZE, sort: 'name,asc', categoryId };
    forkJoin({
      // Las tallas no van sueltas: cada modelo es una tarjeta (fase 8d).
      products: this.catalog.products({ ...query, includeVariants: false }),
      models: this.catalog.productModels(query).pipe(catchError(() => of(EMPTY_MODELS))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ products, models }) => {
          if (seq !== this.requestSeq) {
            return;
          }
          this.loaded.update((list) => [...list, ...products.content.filter((p) => p.active)]);
          this.loadedModels.update((list) => [...list, ...models.content.filter((m) => m.active)]);
          const moreProducts = products.page + 1 < products.totalPages;
          const moreModels = models.page + 1 < models.totalPages;
          this.moreProductsAfter.set(moreProducts ? (products.content.at(-1)?.name ?? null) : null);
          this.moreModelsAfter.set(moreModels ? (models.content.at(-1)?.name ?? null) : null);
          this.hasMore.set(moreProducts || moreModels);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          if (seq !== this.requestSeq) {
            return;
          }
          this.loading.set(false);
          // El servidor no respondió: Vender pasa a sin conexión y la cuadrícula sale de la copia (decisión 353).
          if (isNetworkError(error) && this.offlineCatalog.ready()) {
            this.offlineSales.noteNetworkError();
            this.loadOffline(tab);
          }
        },
      });
  }

  /** Cada favorito se pide al servidor (precio y estado al día); los borrados o inactivos no se muestran. */
  private loadFavorites(): void {
    if (this.offline()) {
      this.loadOffline('favorites');
      return;
    }
    const ids = this.favoriteIds();
    const seq = ++this.requestSeq;
    if (ids.length === 0) {
      this.favoriteProducts.set([]);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const requests: Observable<Product | null>[] = ids.map((id) =>
      this.catalog.product(id, true).pipe(catchError(() => of(null))));
    forkJoin(requests)
      .pipe(map((list) => list.filter((p): p is Product => p !== null && p.active)), takeUntilDestroyed(this.destroyRef))
      .subscribe((list) => {
        if (seq === this.requestSeq) {
          this.favoriteProducts.set(list);
          this.loading.set(false);
        }
      });
  }
}
