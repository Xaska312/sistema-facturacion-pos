import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { map, switchMap } from 'rxjs';
import { BusinessNames, BusinessProfileApi } from '../../core/api/business-profile.api';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/errors/problem';
import { formatDate } from '../../shared/format';
import { ButtonComponent } from '../../shared/ui/button.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { ToastService } from '../../shared/ui/toast.service';

/**
 * Ajustes → Nombre y razón social (decisión 403): el dueño cambia el nombre comercial (el de los tiquetes,
 * cotizaciones, pedidos y correos) y la razón social, una vez cada 30 días. Los demás lo ven. Al guardar se renueva la
 * sesión para que el nombre nuevo salga de una vez en la barra y en "Elegir negocio".
 */
@Component({
  selector: 'app-business-names-section',
  imports: [FormsModule, ButtonComponent, SkeletonComponent],
  template: `
    <section class="card p-4 md:p-6 mb-6 flex flex-col gap-4 max-w-3xl" aria-labelledby="names-title">
      <div>
        <h2 id="names-title" class="text-base font-bold tracking-tight">Nombre y razón social</h2>
        <p class="text-sm text-muted mt-1">
          El nombre comercial sale en los tiquetes, cotizaciones, pedidos y correos. Si cambiaste de razón social o de
          nombre, cámbialo aquí. Se puede una vez cada 30 días.
        </p>
      </div>

      @if (names(); as n) {
        <fieldset [disabled]="!n.canEdit || saving() || !!n.nextChangeAt" class="grid gap-3 sm:grid-cols-2">
          <legend class="sr-only">Nombre y razón social</legend>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Nombre comercial</span>
            <input type="text" class="border rounded-[10px] px-3 min-h-11" maxlength="200" autocomplete="organization"
                   [ngModel]="trade()" (ngModelChange)="trade.set($event)" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Razón social</span>
            <input type="text" class="border rounded-[10px] px-3 min-h-11" maxlength="200"
                   [ngModel]="legal()" (ngModelChange)="legal.set($event)" />
          </label>
        </fieldset>
        @if (!n.canEdit) {
          <p class="text-xs text-muted">Solo el dueño del negocio los cambia.</p>
        } @else if (n.nextChangeAt) {
          <p class="text-sm text-muted" role="status">
            Ya los cambiaste hace poco. Podrás cambiarlos otra vez desde el {{ date(n.nextChangeAt) }}. Si es urgente,
            escríbenos.
          </p>
        } @else {
          <div class="flex flex-wrap items-center gap-3">
            <app-button label="Guardar nombre" icon="pi pi-check" [disabled]="!changed() || !valid()" [loading]="saving()"
                        (clicked)="save()" />
            @if (changed()) {
              <span class="text-xs text-muted">Después de guardar no lo podrás cambiar en 30 días.</span>
            }
          </div>
        }
      } @else {
        <app-skeleton height="5rem" />
      }
    </section>
  `,
})
export class BusinessNamesSectionComponent implements OnInit {
  private readonly api = inject(BusinessProfileApi);
  private readonly auth = inject(AuthService);
  private readonly messages = inject(ToastService);

  protected readonly names = signal<BusinessNames | null>(null);
  protected readonly trade = signal('');
  protected readonly legal = signal('');
  protected readonly saving = signal(false);

  protected readonly changed = computed(() => {
    const n = this.names();
    return !!n && (clean(this.trade()) !== n.tradeName || clean(this.legal()) !== n.legalName);
  });
  protected readonly valid = computed(() => clean(this.trade()).length > 0 && clean(this.legal()).length > 0);

  ngOnInit(): void {
    this.api.names().subscribe({ next: (n) => this.reset(n) });
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }

  protected save(): void {
    if (!this.changed() || !this.valid()) {
      return;
    }
    this.saving.set(true);
    this.api.rename(clean(this.legal()), clean(this.trade()))
      .pipe(switchMap((saved) => this.auth.renew().pipe(switchMap(() => this.auth.loadTenants()), map(() => saved))))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.reset(saved);
          this.messages.add({ severity: 'success', summary: 'Nombre guardado', detail: saved.tradeName });
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.messages.add({ severity: 'error', summary: 'No se guardó', detail: problemMessage(err) });
        },
      });
  }

  private reset(n: BusinessNames): void {
    this.names.set(n);
    this.trade.set(n.tradeName);
    this.legal.set(n.legalName);
  }
}

function clean(value: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}
