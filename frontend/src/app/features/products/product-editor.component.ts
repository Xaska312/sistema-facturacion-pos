import { Component, HostListener, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormArray, FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { EMPTY, Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Category, PriceList, Product, Tax, Unit } from '../../core/api/api.models';
import { CatalogApi } from '../../core/api/catalog.api';
import { OrganizationApi } from '../../core/api/organization.api';
import { AuthService } from '../../core/auth/auth.service';
import { priceFor } from './catalog-text';
import { netCost, profitOf, shownCost } from '../../shared/cost-tax';
import { formatCop } from '../../shared/money';
import { applyFirstBarcode, barcodeGroup, conversionGroup, fillForm, listPriceGroup, productForm, skuFromName, toInput } from './product-form';
import { ConfirmService } from '../../shared/confirm';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { TermComponent } from '../../shared/help/term.component';
import { PesosInputDirective } from '../../shared/forms/pesos-input.directive';
import { permissionFlag } from '../../core/auth/permission-flag';
import { HasUnsavedChanges, warnIfUnsaved } from '../../shared/unsaved-changes';
import { AskaMomentsState } from '../ai/aska-moments-state';
import { CumEntry, MedicinesApi } from '../../core/api/medicines.api';
import {
  applyCum,
  atcCategory,
  fillMedicine,
  medicineForm,
  medicineProblem,
  sameCategoryName,
  suggestedName,
  toMedicineInput,
} from './medicine-form';
import { MedicineSectionComponent } from './medicine-section.component';

/** Alta y edición de un producto: datos, presentaciones, códigos de barras y precios por lista. */
@Component({
  selector: 'app-product-editor',
  imports: [TermComponent, ReactiveFormsModule, FormsModule, PesosInputDirective, RouterLink, ButtonComponent, AppInputDirective, PageHeaderComponent, StatusBadgeComponent,
    MedicineSectionComponent],
  template: `
    <app-page-header [title]="isNew() ? 'Nuevo producto' : (product()?.name ?? 'Producto')">
      @if (product()?.active === false) {
        <app-status-badge status="inactive" />
      }
    </app-page-header>

    @if (product()?.modelId; as modelId) {
      <div class="card p-3 mb-4 max-w-4xl flex flex-wrap items-center gap-2 text-sm" role="note">
        <i class="pi pi-th-large text-brand" aria-hidden="true"></i>
        <span>Esta es una talla de un modelo: el nombre, el precio y los demás datos se cambian en el modelo, para todas
          sus tallas.</span>
        <a [routerLink]="['/app/productos/modelos', modelId]" class="font-medium text-brand hover:underline">Ir al modelo</a>
      </div>
    }

    <form [formGroup]="form" (ngSubmit)="save()" (keydown.enter)="ignoreEnter($event)" class="flex flex-col gap-4 max-w-4xl">
      <fieldset [disabled]="!editable()" class="flex flex-col gap-4">
        <!-- Datos básicos: en el orden en que los piensa quien vende (nombre, precio, costo…) -->
        <section class="card p-4 grid gap-3 md:grid-cols-2">
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Nombre</span>
            <input appInput formControlName="name" placeholder="Ej.: Gaseosa cola 400 ml" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">
              {{ form.controls.openPrice.value ? 'Precio sugerido (se cambia al vender)' : 'Precio de venta (al público)' }}
            </span>
            <input appInput appPesos="2" formControlName="salePrice" />
            <small class="text-muted">{{ formatCop(form.controls.salePrice.value) }} por {{ unitCode(form.controls.baseUnitId.value) }}</small>
          </label>
          <!-- Decisión 388: en un producto nuevo el código de barras va arriba, en un solo campo; la lista completa, en "Más opciones". -->
          @if (!showAll()) {
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Código de barras (opcional)</span>
              <input appInput class="font-mono" [ngModel]="firstBarcode()" [ngModelOptions]="{ standalone: true }"
                     (ngModelChange)="setFirstBarcode($event)" placeholder="Pasa el lector por el empaque" />
              @if (firstBarcodeInvalid()) {
                <small class="text-danger">Solo letras, números, punto o guion (máximo 48).</small>
              } @else {
                <small class="text-muted">¿No tiene código? Déjalo vacío: al vender lo buscas por el nombre.</small>
              }
            </label>
          }
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Costo (lo que te cuesta a ti){{ costTaxed() ? ', con IVA' : '' }}</span>
            <!-- Decisión 348: se escribe como lo da el proveedor (con IVA); se guarda sin IVA. -->
            <input appInput appPesos="2" [ngModel]="costShown()" [ngModelOptions]="{ standalone: true }"
                   (ngModelChange)="typeCost($event)" />
            @if (taxRate() > 0) {
              <span class="flex items-center gap-2 text-sm">
                <input type="checkbox" class="size-4" [checked]="costWithTax()"
                       (change)="costWithTax.set($any($event.target).checked)" />
                <span>El costo trae el IVA incluido
                  @if (costTaxed() && form.controls.cost.value > 0) {
                    <span class="text-muted">(sin IVA: {{ formatCop(form.controls.cost.value) }})</span>
                  }
                </span>
              </span>
            }
            @if (product()?.costLocked) {
              <small class="text-muted">
                <app-term term="costo-promedio">Costo promedio</app-term> que calcula el inventario. Si lo cambias, desde
                ahí sigue con el nuevo y queda en el kardex; las ventas anteriores no cambian.
              </small>
            } @else {
              <small class="text-muted">Opcional. Sirve para saber cuánto ganas.</small>
            }
            <!-- Decisión 334: el margen con el costo de ahora y, si bajó, el precio que lo recupera. -->
            @if (costAdvice(); as a) {
              <small class="flex flex-wrap items-center gap-2" role="status">
                <span>Ganas <strong>{{ formatCop(a.gain) }}</strong> por {{ unitCode(form.controls.baseUnitId.value) || 'unidad' }}@if (a.taxed) { sin IVA}:
                  <strong>{{ a.overCost }} %</strong> sobre el costo ·
                  <app-term term="margen">margen</app-term> {{ a.now }} %@if (a.before !== null && a.before !== a.now) { (antes {{ a.before }} %)}</span>
                @if (a.suggested) {
                  <button type="button" class="text-brand font-medium hover:underline min-h-8"
                          (click)="form.patchValue({ salePrice: a.suggested })">
                    Usar {{ formatCop(a.suggested) }} para volver al {{ a.before }} %</button>
                }
              </small>
            }
          </label>
          @if (showAll()) {
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Impuesto</span>
              <select formControlName="taxId" class="border rounded px-2 py-2">
                @for (t of activeTaxes(); track t.id) {
                  <option [value]="t.id">{{ t.name }}</option>
                }
              </select>
              <small class="text-muted">¿No sabes? La mayoría de productos llevan IVA 19 %.</small>
            </label>
          }
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Categoría (opcional)</span>
            <select formControlName="categoryId" class="border rounded px-2 py-2">
              <option value="">Sin categoría</option>
              @for (c of activeCategories(); track c.id) {
                <option [value]="c.id">{{ categoryPath(c) }}</option>
              }
            </select>
            @if (categorySuggestion(); as suggested) {
              <span class="flex flex-wrap items-center gap-2 text-xs" role="status">
                <span>Sugerida por el código ATC: <strong>{{ suggested }}</strong></span>
                <button type="button" class="text-brand font-medium hover:underline min-h-8" [disabled]="creatingCategory()"
                        (click)="createSuggestedCategory(suggested)">Crearla y usarla</button>
                <button type="button" class="text-muted hover:underline min-h-8" (click)="categorySuggestion.set(null)">
                  No, gracias</button>
              </span>
            }
          </label>
          @if (showAll()) {
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Se vende por</span>
              <select formControlName="baseUnitId" class="border rounded px-2 py-2">
                @for (u of activeUnits(); track u.id) {
                  <option [value]="u.id">{{ u.code }} — {{ u.name }}</option>
                }
              </select>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Código interno (SKU)</span>
              <input appInput formControlName="sku" class="uppercase"
                     [placeholder]="isNew() ? 'Se crea solo con el nombre' : ''" />
              <small class="text-muted">Para encontrarlo rápido. Si lo dejas vacío, lo creamos con el nombre.</small>
            </label>
            <label class="flex items-start gap-2 md:mt-6">
              <input type="checkbox" formControlName="trackInventory" class="mt-1" />
              <span>Llevar control de existencias
                <small class="block text-muted">Desmárcalo para servicios o cosas que no cuentas (bolsas, domicilios).</small>
              </span>
            </label>
            @if (!product()?.modelId) {
              <label class="flex items-start gap-2">
                <input type="checkbox" formControlName="openPrice" class="mt-1" />
                <span>Precio libre: pedir el precio al vender
                  <small class="block text-muted">Para impresiones, anillados o servicios que cambian de precio. Al venderlo
                    escribes cuánto cobras; el precio de arriba queda como sugerido.</small>
                </span>
              </label>
            }
            <label class="flex flex-col gap-1 md:col-span-2">
              <span class="text-sm font-medium">Descripción (opcional)</span>
              <textarea formControlName="description" rows="2" class="border rounded px-2 py-2"></textarea>
            </label>
          }
        </section>

        @if (medicinesOn()) {
          <app-medicine-section [form]="medicine" [disabled]="!editable()" (picked)="onPicked($event)" />
        }

        <!-- Códigos de barras -->
        @if (showAll()) {
          <section class="card p-4 flex flex-col gap-2">
            <header class="flex items-center justify-between">
              <div>
                <h2 class="font-bold tracking-tight">Códigos de barras</h2>
                <p class="text-xs text-muted">Escanea aquí el código del empaque. Si no tiene, toca "Generar código interno".</p>
              </div>
              @if (editable()) {
                <span class="flex gap-2">
                  <app-button label="Generar código interno" size="small" [text]="true" [loading]="generating()"
                            (clicked)="generateBarcode()" />
                  <app-button label="Agregar" size="small" [text]="true" (clicked)="addBarcode()" />
                </span>
              }
            </header>
            @for (group of form.controls.barcodes.controls; track group; let i = $index) {
              <div [formGroup]="group" class="grid grid-cols-12 gap-2 items-end">
                <label class="col-span-5 flex flex-col gap-1">
                  <span class="text-xs">Código {{ group.controls.internal.value ? '(interno)' : '' }}</span>
                  <input appInput formControlName="barcode" class="font-mono" [readonly]="group.controls.internal.value" />
                </label>
                <label class="col-span-5 flex flex-col gap-1">
                  <span class="text-xs">Identifica</span>
                  <select formControlName="unitId" class="border rounded px-2 py-2">
                    <option value="">{{ unitCode(form.controls.baseUnitId.value) }} (unidad base)</option>
                    @for (c of form.controls.conversions.controls; track c) {
                      @if (c.controls.unitId.value) {
                        <option [value]="c.controls.unitId.value">{{ unitCode(c.controls.unitId.value) }}</option>
                      }
                    }
                  </select>
                </label>
                @if (editable()) {
                  <app-button class="col-span-2" label="Quitar" size="small" [text]="true" severity="danger"
                            (clicked)="removeRow(form.controls.barcodes, i)" />
                }
              </div>
            } @empty {
              <p class="text-sm text-muted">Sin códigos. En la venta se podrá buscar por nombre o SKU.</p>
            }
          </section>
        }

        @if (!showAll()) {
          <button type="button" class="self-start text-sm text-brand font-medium hover:underline min-h-10" (click)="openMore()">
            <i class="pi pi-angle-down text-xs" aria-hidden="true"></i> Más opciones: impuesto, unidad, código interno,
            existencias, presentaciones y otras listas de precios
          </button>
        } @else if (showAdvanced()) {
          <!-- Presentaciones -->
          <section class="card p-4 flex flex-col gap-2">
            <header class="flex items-center justify-between">
              <div>
                <h2 class="font-bold tracking-tight">Presentaciones</h2>
                <p class="text-xs text-muted">Ej.: una caja de 24 unidades. Si no pones precio, se calcula precio base × factor.</p>
              </div>
              @if (editable()) {
                <app-button label="Agregar" size="small" [text]="true" (clicked)="addConversion()" />
              }
            </header>
            @for (group of form.controls.conversions.controls; track group; let i = $index) {
              <div [formGroup]="group" class="grid grid-cols-12 gap-2 items-end">
                <label class="col-span-4 flex flex-col gap-1">
                  <span class="text-xs">Unidad</span>
                  <select formControlName="unitId" class="border rounded px-2 py-2">
                    @for (u of activeUnits(); track u.id) {
                      @if (u.id !== form.controls.baseUnitId.value) {
                        <option [value]="u.id">{{ u.code }} — {{ u.name }}</option>
                      }
                    }
                  </select>
                </label>
                <label class="col-span-3 flex flex-col gap-1">
                  <span class="text-xs">Contiene ({{ unitCode(form.controls.baseUnitId.value) }})</span>
                  <input appInput type="number" min="0" step="any" formControlName="factor" />
                </label>
                <label class="col-span-3 flex flex-col gap-1">
                  <span class="text-xs">Precio (opcional)</span>
                  <input appInput appPesos="2" formControlName="salePrice"
                         [placeholder]="formatCop(form.controls.salePrice.value * group.controls.factor.value)" />
                </label>
                @if (editable()) {
                  <app-button class="col-span-2" label="Quitar" size="small" [text]="true" severity="danger"
                            (clicked)="removeRow(form.controls.conversions, i)" />
                }
              </div>
            } @empty {
              <p class="text-sm text-muted">Se vende solo por {{ unitCode(form.controls.baseUnitId.value) }}.</p>
            }
          </section>

          <!-- Precios por lista -->
          @if (extraLists().length > 0) {
            <section class="card p-4 flex flex-col gap-2">
              <header class="flex items-center justify-between">
                <div>
                  <h2 class="font-bold tracking-tight">Precios en otras listas</h2>
                  <p class="text-xs text-muted">Si una lista no tiene precio para una unidad, se usa el de la lista General.</p>
                </div>
                @if (editable()) {
                  <app-button label="Agregar" size="small" [text]="true" (clicked)="addListPrice()" />
                }
              </header>
              @for (group of form.controls.listPrices.controls; track group; let i = $index) {
                <div [formGroup]="group" class="grid grid-cols-12 gap-2 items-end">
                  <label class="col-span-4 flex flex-col gap-1">
                    <span class="text-xs">Lista</span>
                    <select formControlName="priceListId" class="border rounded px-2 py-2">
                      @for (l of extraLists(); track l.id) {
                        <option [value]="l.id">{{ l.name }}</option>
                      }
                    </select>
                  </label>
                  <label class="col-span-3 flex flex-col gap-1">
                    <span class="text-xs">Unidad</span>
                    <select formControlName="unitId" class="border rounded px-2 py-2">
                      <option [value]="form.controls.baseUnitId.value">{{ unitCode(form.controls.baseUnitId.value) }}</option>
                      @for (c of form.controls.conversions.controls; track c) {
                        @if (c.controls.unitId.value) {
                          <option [value]="c.controls.unitId.value">{{ unitCode(c.controls.unitId.value) }}</option>
                        }
                      }
                    </select>
                  </label>
                  <label class="col-span-3 flex flex-col gap-1">
                    <span class="text-xs">Precio</span>
                    <input appInput appPesos="2" formControlName="price" />
                  </label>
                  @if (editable()) {
                    <app-button class="col-span-2" label="Quitar" size="small" [text]="true" severity="danger"
                              (clicked)="removeRow(form.controls.listPrices, i)" />
                  }
                </div>
              } @empty {
                <p class="text-sm text-muted">Usa los precios de la lista General.</p>
              }
            </section>
          }
        } @else {
          <button type="button" class="self-start text-sm text-brand hover:underline" (click)="showAdvanced.set(true)">
            <i class="pi pi-angle-down text-xs" aria-hidden="true"></i> Más opciones: presentaciones (caja de 24…) y otras listas de precios
          </button>
        }
      </fieldset>

      @if (editable()) {
        <div class="flex justify-end gap-2">
          <a routerLink="/app/productos"><app-button label="Cancelar" [text]="true" severity="secondary" /></a>
          <app-button type="submit" label="Guardar" [loading]="saving()" [disabled]="form.invalid" />
        </div>
      }
    </form>
  `,
})
export class ProductEditorComponent implements OnInit, HasUnsavedChanges {
  private readonly moments = inject(AskaMomentsState);
  /** Parámetro de ruta :id (ausente en /nuevo). */
  readonly id = input<string>();
  private readonly organization = inject(OrganizationApi);
  private readonly authService = inject(AuthService);
  /** Si los precios del negocio incluyen IVA (para el margen, decisión 334); sin permiso de ver ajustes, sí. */
  private readonly includesTax = signal(true);

  /**
   * Margen con el costo que está en el formulario y el de antes (el guardado); si el margen bajó, el precio que lo
   * recupera, redondeado hacia arriba a $100 (decisión 334). Null si no hay precio o costo.
   */
  protected costAdvice(): { now: number; before: number | null; suggested: number | null; gain: number;
    overCost: number; taxed: boolean } | null {
    const v = this.form.getRawValue();
    const rate = this.taxRate();
    const price = Number(v.salePrice ?? 0);
    // El costo del formulario ya está sin IVA (decisión 348).
    const cost = Number(v.cost ?? 0);
    const profit = profitOf(price, cost, rate, this.includesTax());
    if (!profit || v.openPrice) {
      return null;
    }
    const saved = this.product();
    const before = saved && saved.cost > 0 && Number(saved.salePrice) === price
      ? profitOf(price, Number(saved.cost), rate, this.includesTax())?.margin ?? null : null;
    const now = profit.margin;
    const suggested = before !== null && before > 0 && before < 100 && now < before - 1
      ? priceFor(cost, before, rate, this.includesTax())
      : null;
    return { now, before, suggested, gain: profit.gain, overCost: profit.overCost, taxed: rate > 0 };
  }

  /** IVA del impuesto elegido (%), 0 si no lleva. */
  protected taxRate(): number {
    return this.taxes().find((t) => t.id === this.form.controls.taxId.value)?.rate ?? 0;
  }

  /**
   * El costo se escribe con IVA (decisión 348): por defecto lo que diga Ajustes ("Los costos de los proveedores traen
   * el IVA incluido"), y cada producto lo puede cambiar. Solo afecta cómo se escribe: el formulario guarda sin IVA.
   */
  protected readonly costWithTax = signal(true);

  protected costTaxed(): boolean {
    return this.costWithTax() && this.taxRate() > 0;
  }

  /** Lo que se ve en el campo de costo: el costo sin IVA del formulario, con su IVA si se escribe así. */
  protected costShown(): number {
    return shownCost(Number(this.form.controls.cost.value ?? 0), this.taxRate(), this.costWithTax());
  }

  protected typeCost(value: number | null): void {
    const typed = Number(value ?? 0);
    const control = this.form.controls.cost;
    // Sin cambiar lo que se ve no se toca el costo guardado (así no queda un "Cambio de costo" por centavos).
    if (typed === this.costShown()) {
      return;
    }
    control.setValue(netCost(typed, this.taxRate(), this.costWithTax()));
    control.markAsDirty();
  }
  /** Datos para empezar el producto desde la factura de un proveedor (decisión 290): ?nombre=…&codigo=…&costo=… */
  readonly nombre = input<string>();
  readonly codigo = input<string>();
  readonly costo = input<string>();

  private readonly fb = inject(FormBuilder);
  private readonly api = inject(CatalogApi);
  private readonly router = inject(Router);
  private readonly messages = inject(ToastService);
  protected readonly canEdit = permissionFlag('products:manage');
  private readonly canAdjustStock = permissionFlag('inventory:adjust');
  private readonly confirm = inject(ConfirmService);
  private readonly medicines = inject(MedicinesApi);
  /** Módulo Medicamentos (Fase 13-1, decisión 279): ficha del medicamento debajo de los datos básicos. */
  protected readonly medicinesOn = permissionFlag('module:medicines');
  protected readonly medicine = medicineForm(this.fb);
  /** Categoría que sugiere el ATC y que el negocio aún no tiene (Fase 13-2): se ofrece crearla, nunca se impone. */
  protected readonly categorySuggestion = signal<string | null>(null);
  protected readonly creatingCategory = signal(false);
  /** Una talla de un modelo no se edita aquí (fase 8d): solo desde su modelo. */
  protected readonly editable = computed(() => this.canEdit() && !this.product()?.modelId);
  protected readonly formatCop = formatCop;

  protected readonly form = productForm(this.fb);
  protected readonly product = signal<Product | null>(null);
  protected readonly categories = signal<Category[]>([]);
  protected readonly units = signal<Unit[]>([]);
  protected readonly taxes = signal<Tax[]>([]);
  protected readonly priceLists = signal<PriceList[]>([]);
  protected readonly saving = signal(false);
  protected readonly generating = signal(false);
  /** Presentaciones y otras listas de precios: escondidas al empezar (fase de arranque), visibles si el producto las usa. */
  protected readonly showAdvanced = signal(false);
  /** Producto nuevo: "Más opciones" abierto (decisión 388). Al editar se ve todo. */
  protected readonly moreOpen = signal(false);
  protected readonly isNew = computed(() => !this.id());
  protected readonly activeCategories = computed(() => this.categories().filter((c) => c.active));
  protected readonly activeUnits = computed(() => this.units().filter((u) => u.active));
  protected readonly activeTaxes = computed(() => this.taxes().filter((t) => t.active));
  protected readonly extraLists = computed(() => this.priceLists().filter((l) => l.active && !l.defaultList));
  /** Ya se guardó: salir hacia la lista no debe preguntar. */
  private saved = false;

  /** Lo que trae la factura: nombre, código de barras (si parece uno) y costo sin IVA. Lo demás lo completa la persona. */
  private prefillFromInvoice(): void {
    const name = this.nombre()?.trim().slice(0, 200);
    if (name) {
      this.form.patchValue({ name });
    }
    const cost = Number(this.costo());
    if (cost > 0) {
      this.form.patchValue({ cost: Math.round(cost * 100) / 100 });
    }
    const code = this.codigo()?.trim();
    if (code && /^[0-9]{8,14}$/.test(code)) {
      this.form.controls.barcodes.push(barcodeGroup(this.fb, code, '', false));
    }
  }

  ngOnInit(): void {
    if (this.authService.hasPermission('settings:read')) {
      this.organization.settings().subscribe({
        next: (s) => {
          this.includesTax.set(s.pricesIncludeTax);
          this.costWithTax.set(s.costsIncludeTax !== false);
        },
        error: () => undefined,
      });
    }
    forkJoin({
      categories: this.api.categories(),
      units: this.api.units(),
      taxes: this.api.taxes(),
      priceLists: this.api.priceLists(),
    }).subscribe((refs) => {
      this.categories.set(refs.categories);
      this.units.set(refs.units);
      this.taxes.set(refs.taxes);
      this.priceLists.set(refs.priceLists);
      const id = this.id();
      if (id) {
        this.api.product(id).subscribe((p) => {
          this.product.set(p);
          fillForm(this.fb, this.form, p);
          this.showAdvanced.set(p.conversions.length > 0 || p.listPrices.length > 0);
        });
        if (this.medicinesOn()) {
          this.medicines.sheet(id).subscribe((sheet) => sheet && fillMedicine(this.medicine, sheet));
        }
      } else {
        const und = refs.units.find((u) => u.code === 'UND');
        const iva = refs.taxes.find((t) => t.code === 'IVA19');
        this.form.patchValue({ baseUnitId: und?.id ?? '', taxId: iva?.id ?? '' });
        this.prefillFromInvoice();
      }
    });
  }

  protected unitCode(id: string): string {
    return this.units().find((u) => u.id === id)?.code ?? '';
  }

  protected categoryPath(category: Category): string {
    const byId = new Map<string, Category>(this.categories().map((c) => [c.id, c] as const));
    const names = [category.name];
    let parent = category.parentId ? byId.get(category.parentId) : undefined;
    while (parent && names.length < 10) {
      names.unshift(parent.name);
      parent = parent.parentId ? byId.get(parent.parentId) : undefined;
    }
    return names.join(' › ');
  }

  hasUnsavedChanges(): boolean {
    return this.editable() && !this.saved && (this.form.dirty || this.medicine.dirty);
  }

  /**
   * Presentación elegida del catálogo CUM: llena la ficha; en un producto nuevo sugiere el nombre del registro y el
   * impuesto Excluido (los medicamentos están excluidos de IVA, Estatuto Tributario art. 424).
   */
  protected onPicked(entry: CumEntry): void {
    applyCum(this.medicine, entry);
    this.suggestCategory(entry.atc);
    if (!this.form.controls.name.value.trim()) {
      this.form.controls.name.setValue(suggestedName(entry));
      this.form.controls.name.markAsDirty();
    }
    if (this.isNew()) {
      const excluded = this.taxes().find((t) => t.code === 'EXCLUIDO' && t.active);
      if (excluded && this.form.controls.taxId.value !== excluded.id) {
        this.form.controls.taxId.setValue(excluded.id);
        this.messages.add({ severity: 'info', summary: 'Impuesto: Excluido',
          detail: 'Los medicamentos están excluidos de IVA. Cámbialo si no aplica.', life: 5000 });
      }
    }
  }
  /**
   * Sugerencia de categoría por el ATC (Fase 13-2): solo si el producto no tiene categoría. Si el negocio ya tiene una
   * con ese nombre se elige; si no, se ofrece crearla.
   */
  private suggestCategory(atc: string | null): void {
    const name = atcCategory(atc);
    this.categorySuggestion.set(null);
    if (!name || this.form.controls.categoryId.value) {
      return;
    }
    const existing = this.activeCategories().find((c) => sameCategoryName(c.name, name));
    if (existing) {
      this.form.controls.categoryId.setValue(existing.id);
      this.form.controls.categoryId.markAsDirty();
    } else if (this.canEdit()) {
      this.categorySuggestion.set(name);
    }
  }

  protected createSuggestedCategory(name: string): void {
    this.creatingCategory.set(true);
    this.api.saveCategory(null, name, null).subscribe({
      next: (category) => {
        this.categories.update((list) => [...list, category]);
        this.form.controls.categoryId.setValue(category.id);
        this.form.controls.categoryId.markAsDirty();
        this.categorySuggestion.set(null);
        this.creatingCategory.set(false);
      },
      error: () => this.creatingCategory.set(false),
    });
  }


  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    warnIfUnsaved(event, this.hasUnsavedChanges());
  }

  addConversion(): void {
    this.form.controls.conversions.push(conversionGroup(this.fb));
    this.form.markAsDirty();
  }

  addBarcode(): void {
    this.form.controls.barcodes.push(barcodeGroup(this.fb));
    this.form.markAsDirty();
  }

  /** Quitar una fila (presentación, código o precio por lista) también es un cambio sin guardar. */
  protected removeRow(rows: FormArray, index: number): void {
    rows.removeAt(index);
    this.form.markAsDirty();
  }

  addListPrice(): void {
    const first = this.extraLists()[0];
    this.form.controls.listPrices.push(
      listPriceGroup(this.fb, first?.id ?? '', this.form.controls.baseUnitId.value, this.form.controls.salePrice.value));
    this.form.markAsDirty();
  }

  generateBarcode(): void {
    this.generating.set(true);
    this.api.internalBarcode().subscribe({
      next: ({ barcode }) => {
        this.generating.set(false);
        this.form.controls.barcodes.push(barcodeGroup(this.fb, barcode, '', true));
        this.form.markAsDirty();
      },
      error: () => this.generating.set(false),
    });
  }

  /**
   * ¿Se ven todos los campos? Al editar, siempre; en uno nuevo, al abrir "Más opciones", o si un campo escondido
   * quedó sin llenar (el botón Guardar no debe quedar apagado sin que se vea por qué).
   */
  protected showAll(): boolean {
    const c = this.form.controls;
    return !this.isNew() || this.moreOpen() || c.taxId.invalid || c.baseUnitId.invalid || c.barcodes.length > 1;
  }

  protected openMore(): void {
    this.moreOpen.set(true);
    this.showAdvanced.set(true);
  }

  protected firstBarcode(): string {
    return this.form.controls.barcodes.at(0)?.controls.barcode.value ?? '';
  }

  protected firstBarcodeInvalid(): boolean {
    const barcodes = this.form.controls.barcodes;
    return barcodes.length > 0 && barcodes.at(0).invalid;
  }

  /** El campo de arriba maneja el primer código (decisión 388). */
  protected setFirstBarcode(value: string): void {
    applyFirstBarcode(this.fb, this.form, value);
  }

  /**
   * Enter en un campo no guarda: el lector de códigos termina cada lectura con Enter y guardaba el producto a medio
   * crear (QA UI-1). Se guarda solo con el botón "Guardar".
   */
  protected ignoreEnter(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      event.preventDefault();
    }
  }

  save(): void {
    if (!this.form.controls.sku.value.trim()) {
      const sku = skuFromName(this.form.controls.name.value);
      if (!sku) {
        this.messages.add({ severity: 'warn', summary: 'Falta el nombre', detail: 'Escribe el nombre del producto.' });
        return;
      }
      this.form.controls.sku.setValue(sku);
    }
    const medicineIssue = this.medicinesOn() ? medicineProblem(this.medicine) : null;
    if (medicineIssue) {
      this.messages.add({ severity: 'warn', summary: 'Revisa la ficha del medicamento', detail: medicineIssue });
      return;
    }
    const input = toInput(this.form);
    const current = this.product();
    this.saving.set(true);
    const request = current ? this.api.updateProduct(current.id, input) : this.api.createProduct(input);
    request.pipe(switchMap((saved) => this.saveMedicine(saved))).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.messages.add({ severity: 'success', summary: 'Producto guardado', detail: saved.name });
        this.saved = true;
        if (!current) {
          this.moments.productCreatedByHand();
        }
        if (!current && saved.trackInventory && this.canAdjustStock()) {
          this.offerInitialStock(saved);
        } else {
          void this.router.navigate(['/app/productos']);
        }
      },
      error: () => this.saving.set(false),
    });
  }

  /**
   * Guarda la ficha después del producto (si cambió o el producto es nuevo). Si la ficha falla, el producto ya quedó
   * guardado: se abre su edición para corregirla.
   */
  private saveMedicine(saved: Product): Observable<Product> {
    const sheet = this.medicinesOn() ? toMedicineInput(this.medicine) : null;
    if (!sheet || (!this.medicine.dirty && this.product())) {
      return of(saved);
    }
    return this.medicines.saveSheet(saved.id, sheet).pipe(
      map(() => {
        this.medicine.markAsPristine();
        return saved;
      }),
      catchError(() => {
        this.saving.set(false);
        this.saved = true;
        this.messages.add({ severity: 'warn', summary: 'Producto guardado sin su ficha',
          detail: 'Corrige la ficha del medicamento y guarda de nuevo.' });
        void this.router.navigate(['/app/productos', saved.id]);
        return EMPTY;
      }),
    );
  }

  /** Producto nuevo: el siguiente paso natural es decir cuántos hay (sin buscar dónde se hace). */
  private offerInitialStock(product: Product): void {
    this.confirm.ask({
      header: 'Producto creado',
      message: `¿Quieres registrar ahora cuántas unidades de ${product.name} tienes en el local?`,
      acceptLabel: 'Sí, registrar existencias',
      rejectLabel: 'Ahora no',
      accept: () => void this.router.navigate(['/app/inventario/nuevo/saldo-inicial'],
        { queryParams: { producto: product.id } }),
      reject: () => void this.router.navigate(['/app/productos']),
    });
  }
}
