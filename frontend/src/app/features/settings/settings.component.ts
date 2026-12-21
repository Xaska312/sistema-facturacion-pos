import { PaymentMethodsSectionComponent } from './payment-methods-section.component';
import { ConsumptionTaxSectionComponent } from './consumption-tax-section.component';
import { TechnicalDirectorSectionComponent } from '../pharmacy/technical-director-section.component';
import { XaskaIaLogoComponent } from '../../shared/brand/xaska-ia-logo.component';
import { DigestSettingsComponent } from '../ai/digest-settings.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { Observable } from 'rxjs';
import { BusinessSettings, Subscription, SubscriptionStatus } from '../../core/api/api.models';
import { OrganizationApi } from '../../core/api/organization.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import { AuthService } from '../../core/auth/auth.service';
import { includedText } from '../platform/plan-features';
import { formatDate } from '../../shared/format';
import { formatCop } from '../../shared/money';
import { FormDialogComponent } from '../../shared/forms/form-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { BrandingSectionComponent } from './branding-section.component';
import { settingsIndex } from './settings-index';
import { PrinterSectionComponent } from './printer-section.component';
import { BusinessNamesSectionComponent } from './business-names-section.component';
import { BusinessProfileSectionComponent } from './business-profile-section.component';
import { maxLines } from '../../shared/receipt/doc-header';
import { DEFAULT_REMINDER, MAX_REMINDER, REMINDER_VARIABLES, isDefaultReminder, reminderMessage }
  from '../credit/credit-text';

/** Zonas horarias de Colombia y vecinas más usadas; el backend acepta cualquier zona IANA válida. */
export const TIMEZONES = ['America/Bogota', 'America/Panama', 'America/Lima', 'America/Guayaquil', 'America/Caracas'];

/** Hora en que empieza el día del negocio (decisión 380): de medianoche a las 11:00 a. m. */
export const DAY_START_HOURS: readonly { value: number; label: string }[] = Array.from({ length: 12 }, (_, h) => ({
  value: h,
  label: h === 0 ? 'Medianoche (12:00 a. m.)' : `${h}:00 a. m.`,
}));

/** El nombre escrito para confirmar coincide con el del negocio (sin distinguir mayúsculas ni espacios extremos). */
export function confirmsName(typed: string, tradeName: string | null | undefined): boolean {
  return !!tradeName && typed.trim().toLocaleLowerCase('es-CO') === tradeName.trim().toLocaleLowerCase('es-CO');
}

/** Nombre para el usuario (el valor guardado sigue siendo la zona IANA). */
const TIMEZONE_LABEL: Record<string, string> = {
  'America/Bogota': 'Colombia (Bogotá)',
  'America/Panama': 'Panamá',
  'America/Lima': 'Perú (Lima)',
  'America/Guayaquil': 'Ecuador (Guayaquil)',
  'America/Caracas': 'Venezuela (Caracas)',
};

@Component({
  selector: 'app-settings',
  imports: [RouterLink, PaymentMethodsSectionComponent, DigestSettingsComponent, XaskaIaLogoComponent, ConsumptionTaxSectionComponent, TechnicalDirectorSectionComponent, ReactiveFormsModule, FormsModule, ButtonComponent, AppInputDirective, PageHeaderComponent, FormDialogComponent,
    BrandingSectionComponent, PrinterSectionComponent, BusinessNamesSectionComponent, BusinessProfileSectionComponent],
  template: `
    <app-page-header title="Ajustes del negocio" description="Cómo funciona tu negocio: tipo y módulos, inventario, impuestos, zona horaria, moneda, tiquete y marca." />

    <!-- Decisión 389: índice de la página, solo con las partes que se ven. -->
    <nav class="card p-3 mb-6 max-w-3xl" aria-label="Partes de Ajustes">
      <p class="text-xs font-bold text-muted px-1 mb-2">En esta página</p>
      <ul class="flex flex-wrap gap-2">
        @for (e of index(); track e.id) {
          <li><button type="button" class="settings-chip" (click)="goTo(e.id)">{{ e.label }}</button></li>
        }
      </ul>
    </nav>

    <app-business-names-section id="nombre" class="block scroll-mt-24" />
    <app-business-profile-section id="tipo" class="block scroll-mt-24" />

    @if (sub(); as s) {
      <section id="suscripcion" class="card p-4 md:p-6 mb-6 flex flex-col gap-4 max-w-2xl scroll-mt-24">
        <h2 class="text-base font-bold tracking-tight">Suscripción</h2>
        <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Plan</dt>
            <dd class="font-medium">{{ s.plan.name }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Estado</dt>
            <dd>{{ statusLabel(s.status) }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Inicio</dt>
            <dd>{{ formatDate(s.startedAt) }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Fin</dt>
            <dd>{{ formatDate(s.endsAt) }} @if (s.daysLeft > 0) { <span class="text-muted">({{ s.daysLeft === 1 ? 'queda 1 día' : 'quedan ' + s.daysLeft + ' días' }})</span> }</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Uso de sucursales</dt>
            <dd>{{ s.usage.branches }} de {{ s.entitled.maxBranches ?? 'sin límite' }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Uso de usuarios</dt>
            <dd>{{ s.usage.users }} de {{ s.entitled.maxUsers ?? 'sin límite' }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Uso de cajas</dt>
            <dd>{{ s.usage.registers }} de {{ s.entitled.maxRegisters ?? 'sin límite' }}</dd>
          </div>
          @if (s.entitled.maxInvoiceScans > 0) {
            <div class="flex flex-col gap-1">
              <dt class="text-muted flex items-center gap-1"><app-xaska-ia-logo size="sm" />Facturas leídas con IA este mes</dt>
              <dd>{{ s.usage.invoiceScans }} de {{ s.entitled.maxInvoiceScans }}</dd>
            </div>
          }
          <div class="flex flex-col gap-1 sm:col-span-2">
            <dt class="text-muted">Incluye</dt>
            <dd>{{ included(s.entitled.modules, s.entitled.features) }}</dd>
          </div>
          @if (s.priceLockedUntil) {
            <div class="flex flex-col gap-1 sm:col-span-2">
              <dt class="text-muted">Tu precio</dt>
              <dd>Se mantiene hasta el {{ formatDate(s.priceLockedUntil) }}, como cliente de antes de los planes nuevos.</dd>
            </div>
          }
          @if (s.plan.monthlyPrice !== null || s.plan.annualPrice !== null) {
            <div class="flex flex-col gap-1 sm:col-span-2">
              <dt class="text-muted">Precio</dt>
              <dd>
                @if (s.plan.monthlyPrice !== null) { {{ cop(s.plan.monthlyPrice) }} mes }
                @if (s.plan.monthlyPrice !== null && s.plan.annualPrice !== null) { <span class="text-muted mx-1">•</span> }
                @if (s.plan.annualPrice !== null) { {{ cop(s.plan.annualPrice) }} año }
              </dd>
            </div>
          }
          @if (canEdit()) {
            <div class="sm:col-span-2">
              <a routerLink="/app/planes" class="plans-cta">
                <span class="plans-cta-icon" aria-hidden="true"><i class="pi pi-credit-card"></i></span>
                <span class="flex-1 min-w-0">
                  <span class="block font-bold">Planes y pagos</span>
                  <span class="block text-xs plans-cta-sub">Renueva, cambia de plan, agrega Aska, módulos o cupos y paga por Bre-B.</span>
                </span>
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
              </a>
            </div>
          }
        </dl>

        @if (s.payments.length > 0) {
          <h3 class="text-sm font-semibold mt-2">Pagos registrados</h3>
          <div class="overflow-x-auto border border-line rounded">
            <table class="w-full text-left text-sm whitespace-nowrap">
              <caption class="sr-only">Pagos registrados</caption>
              <thead class="bg-surface-alt border-b border-line text-muted">
                <tr>
                  <th scope="col" class="p-2 font-medium">Fecha</th>
                  <th scope="col" class="p-2 font-medium">Periodo</th>
                  <th scope="col" class="p-2 font-medium">Valor</th>
                  <th scope="col" class="p-2 font-medium">Medio</th>
                  <th scope="col" class="p-2 font-medium">Referencia</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-line">
                @for (p of s.payments; track p.id) {
                  <tr>
                    <td class="p-2">{{ formatDate(p.createdAt) }}</td>
                    <td class="p-2">{{ formatDate(p.periodStart) }} – {{ formatDate(p.periodEnd) }}</td>
                    <td class="p-2">{{ p.source === 'CODE' ? '—' : cop(p.amount) }}</td>
                    <td class="p-2">{{ p.source === 'CODE' ? 'Código de activación' : p.method }}</td>
                    <td class="p-2">{{ p.reference ?? '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }

    <form [formGroup]="form" (ngSubmit)="save()" class="card p-4 md:p-6 flex flex-col gap-4 max-w-2xl">
      <fieldset [disabled]="!canEdit()" class="flex flex-col gap-4">
        <h2 id="ventas" class="text-base font-bold tracking-tight scroll-mt-24">Ventas e impuestos</h2>
        <label class="flex items-start gap-3">
          <input type="checkbox" class="mt-1" formControlName="allowNegativeStock" />
          <span><span class="font-medium">Permitir vender sin existencias</span>
            <span class="block text-sm text-muted">Si está apagado, una venta sin stock suficiente se rechaza.</span></span>
        </label>
        <label class="flex items-start gap-3">
          <input type="checkbox" class="mt-1" formControlName="pricesIncludeTax" />
          <span><span class="font-medium">Los precios incluyen impuestos</span>
            <span class="block text-sm text-muted">El precio de venta ya trae el IVA incluido.</span></span>
        </label>
        <!-- Decisión 348 -->
        <label class="flex items-start gap-3">
          <input type="checkbox" class="mt-1" formControlName="costsIncludeTax" />
          <span><span class="font-medium">Los costos de mis proveedores traen el IVA incluido</span>
            <span class="block text-sm text-muted">Escribes el costo como te lo cobran y la app le quita el IVA para
              calcular bien tu ganancia (el IVA que pagas lo descuentas del que cobras). Cada producto lo puede
              cambiar. <a routerLink="/app/productos/revisar-costos" class="text-brand hover:underline">Revisar los costos
              que ya escribiste con IVA</a></span></span>
        </label>
        <label class="flex items-start gap-3">
          <input type="checkbox" class="mt-1" formControlName="cashCloseEmail" />
          <span><span class="font-medium">Enviarme el resumen de cada cierre de caja</span>
            <span class="block text-sm text-muted">Al cerrar una caja, al correo del dueño llegan las ventas, los medios
              de pago y la diferencia del arqueo, aunque cierre un cajero.</span></span>
        </label>
        <!-- Decisión 402 -->
        <label class="flex flex-col gap-1 max-w-md">
          <span class="text-sm font-medium">Categorías en Vender y Mesas</span>
          <select formControlName="categoryPanel" class="border rounded px-2 py-2" aria-describedby="category-panel-help">
            <option [ngValue]="true">Botón "Todas las categorías" (en orden alfabético)</option>
            <option [ngValue]="false">Fila de categorías que se desliza de lado (como antes)</option>
          </select>
          <span id="category-panel-help" class="text-xs text-muted">Cómo se eligen las categorías encima de los
            productos al vender y al pedir en una mesa.</span>
        </label>
        <div class="grid gap-4 md:grid-cols-2">
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Descuento máximo sin autorización (%)</span>
            <input appInput type="number" min="0" max="100" step="0.5" formControlName="maxDiscountPercent"
                   aria-describedby="discount-help" />
            <span id="discount-help" class="text-xs text-muted">
              Cualquier vendedor puede descontar hasta este porcentaje por producto; más allá, solo quien tiene el
              permiso de dar descuentos.
            </span>
          </label>
        </div>
        <h2 id="horario" class="text-base font-bold tracking-tight mt-2 scroll-mt-24">Horario y moneda</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Zona horaria</span>
            <select formControlName="timezone" class="border rounded px-2 py-2">
              @for (zone of timezones; track zone) {
                <option [value]="zone">{{ timezoneLabel(zone) }}</option>
              }
            </select>
          </label>
          <!-- Decisión 380: la noche de un bar no se parte en dos días en los reportes. -->
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">El día del negocio empieza a las</span>
            <select formControlName="dayStartHour" class="border rounded px-2 py-2" aria-describedby="day-start-help">
              @for (h of dayStartHours; track h.value) {
                <option [ngValue]="h.value">{{ h.label }}</option>
              }
            </select>
            <span id="day-start-help" class="text-xs text-muted">
              Si atiendes después de medianoche (un bar que cierra a las 3 a. m.), elige una hora después del cierre, por
              ejemplo 6:00 a. m.: lo vendido en la madrugada cuenta en el día anterior en Reportes, Inicio y Aska.
            </span>
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Moneda</span>
            <select formControlName="currency" class="border rounded px-2 py-2">
              <option value="COP">Peso colombiano (COP)</option>
            </select>
          </label>
        </div>
        <h2 id="documentos" class="text-base font-bold tracking-tight mt-2 scroll-mt-24">Tiquete y documentos</h2>
        <!-- Decisión 331: un solo campo libre para el encabezado de tiquetes, pedidos, cotizaciones e informes. -->
        <label id="encabezado" class="flex flex-col gap-1 scroll-mt-24">
          <span class="text-sm font-medium">Encabezado de los documentos</span>
          <textarea formControlName="receiptHeader" rows="4" maxlength="500" class="border rounded px-2 py-2"
                    aria-describedby="header-help" [placeholder]="headerPlaceholder"></textarea>
          <span id="header-help" class="text-xs text-muted">En este apartado puedes poner información relevante de tu
            negocio a tu gusto, como dirección, teléfono, NIT. Marca cada información en un renglón separado para
            mejorar la vista en tus documentos. Sale debajo del nombre del negocio en tiquetes, pedidos, cotizaciones e
            informes de caja (hasta 8 renglones).</span>
          @if (form.controls.receiptHeader.errors?.['tooManyLines']) {
            <span class="text-xs text-danger">Usa máximo 8 renglones.</span>
          }
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Pie del recibo</span>
          <textarea formControlName="receiptFooter" rows="3" maxlength="500" class="border rounded px-2 py-2"
                    aria-describedby="footer-help"></textarea>
          <span id="footer-help" class="text-xs text-muted">Sale al final de cada tiquete: horario, redes sociales,
            política de cambios…</span>
        </label>
      </fieldset>
      <!-- Con Cotizaciones apagado (Fase 12a) sus valores se conservan pero no se muestran. -->
      @if (hasQuotes()) {
        <fieldset class="flex flex-col gap-4" [disabled]="!canEdit()">
          <legend id="cotizaciones" class="text-base font-bold tracking-tight mb-2 scroll-mt-24">Cotizaciones</legend>
          <label class="flex flex-col gap-1 max-w-xs">
            <span class="text-sm font-medium">Días de vigencia por defecto</span>
            <input appInput type="number" min="1" max="365" step="1" formControlName="quoteValidityDays"
                   aria-describedby="quote-days-help" />
            <span id="quote-days-help" class="text-xs text-muted">Una cotización nueva vale hasta hoy más estos días
              (de 1 a 365). Se puede cambiar en cada una.</span>
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Condiciones por defecto</span>
            <textarea formControlName="quoteTerms" rows="3" maxlength="1000" class="border rounded px-2 py-2"
                      aria-describedby="quote-terms-help"></textarea>
            <span id="quote-terms-help" class="text-xs text-muted">Salen en el PDF de cada cotización nueva: anticipo,
              tiempo de entrega, garantía, formas de pago…</span>
          </label>
        </fieldset>
      }
      <!-- Decisión 344: el mensaje con que se recuerda el fiado por WhatsApp. -->
      @if (hasCredit()) {
        <fieldset class="flex flex-col gap-4" [disabled]="!canEdit()">
          <legend id="fiados" class="text-base font-bold tracking-tight mb-2 scroll-mt-24">Fiados</legend>
          <div class="flex flex-col gap-1">
            <label for="credit-reminder" class="text-sm font-medium">Mensaje para recordar el fiado por WhatsApp</label>
            <textarea #reminderBox id="credit-reminder" formControlName="creditReminder" rows="4"
                      [maxlength]="maxReminder" class="border rounded px-2 py-2"
                      aria-describedby="reminder-help reminder-preview"></textarea>
            <span id="reminder-help" class="text-xs text-muted">Es el texto que se abre en WhatsApp con "Recordar" en
              Fiados. Toca una variable para ponerla donde está el cursor; al enviarlo se cambia por el dato del
              cliente.</span>
            <div class="flex flex-wrap gap-2" role="group" aria-label="Variables del mensaje">
              @for (v of reminderVariables; track v.key) {
                <button type="button" class="reminder-var" [title]="v.meaning" [attr.aria-label]="'Poner ' + v.key + ': ' + v.meaning"
                        (click)="insertVariable(reminderBox, v.key)">{{ v.key }}</button>
              }
            </div>
            <p id="reminder-preview" class="text-sm rounded-lg bg-surface-alt px-3 py-2 mt-1">
              <span class="text-xs text-muted block">Así le llega a un cliente de ejemplo:</span>{{ reminderPreview() }}
            </p>
            @if (!reminderIsDefault()) {
              <div>
                <app-button label="Volver al mensaje de siempre" icon="pi pi-replay" severity="secondary" [text]="true"
                            size="small" (clicked)="restoreReminder()" />
              </div>
            }
          </div>
        </fieldset>
      }
      <!-- Restaurante (Fase 12b-5): con Mesas apagado el valor se conserva pero no se muestra. -->
      @if (hasTables()) {
        <fieldset class="flex flex-col gap-4" [disabled]="!canEdit()">
          <legend id="mesas" class="text-base font-bold tracking-tight mb-2 scroll-mt-24">Mesas</legend>
          <label class="flex flex-col gap-1 max-w-xs">
            <span class="text-sm font-medium">Propina sugerida (%)</span>
            <input appInput type="number" min="0" max="20" step="1" formControlName="tipPercent"
                   aria-describedby="tip-help" />
            <span id="tip-help" class="text-xs text-muted">Al cobrar una mesa se le pregunta al cliente si la incluye
              (es voluntaria y va aparte de la venta, sin impuestos). Lo usual es 10; 0 para no sugerirla.</span>
          </label>
        </fieldset>
      }
      <!-- Medicamentos (Fase 13-3): aviso de vencimiento de los lotes. -->
      @if (hasMedicines()) {
        <fieldset class="flex flex-col gap-4" [disabled]="!canEdit()">
          <legend id="vencimientos" class="text-base font-bold tracking-tight mb-2 scroll-mt-24">Vencimientos</legend>
          <label class="flex flex-col gap-1 max-w-xs">
            <span class="text-sm font-medium">Avisar con cuántos meses de anticipación</span>
            <input appInput type="number" min="1" max="12" step="1" formControlName="expiryAlertMonths"
                   aria-describedby="expiry-help" />
            <span id="expiry-help" class="text-xs text-muted">Los lotes que vencen dentro de ese tiempo salen en
              Vencimientos y con la marca "Vence pronto" al vender. Lo usual es 3.</span>
          </label>
        </fieldset>
      }
      @if (canEdit()) {
        <!-- Decisión 389: con cambios sin guardar, el botón acompaña al bajar por la página. -->
        <div class="flex justify-end items-center gap-3 z-10 bottom-24" [class.save-bar]="form.dirty">
          @if (form.dirty) {
            <span class="text-sm text-muted">Tienes cambios sin guardar</span>
          }
          <app-button type="submit" label="Guardar" [loading]="saving()" [disabled]="form.invalid || form.pristine" />
        </div>
      } @else {
        <p class="text-sm text-muted">Solo lectura: no tienes permiso para modificar los ajustes.</p>
      }
    </form>

    @if (hasTables() && canEdit()) {
      <app-consumption-tax-section id="inc" class="block scroll-mt-24" />
    }

    @if (hasMedicines()) {
      <app-technical-director-section id="director" class="block mt-4 scroll-mt-24" />
    }

    <app-branding-section id="marca" class="block scroll-mt-24" />

    <app-payment-methods-section id="medios-pago" class="block scroll-mt-24" [canEdit]="canEdit()" />

    @if (canDigest()) {
      <app-digest-settings id="resumen-aska" class="block scroll-mt-24" />
    }

    @if (canDirectPrint()) {
      <app-printer-section id="impresora" class="block scroll-mt-24" />
    }

    @if (isOwner()) {
      <section id="eliminar" class="card p-4 md:p-6 mt-6 max-w-2xl border border-danger scroll-mt-24" aria-labelledby="danger-title">
        <h2 id="danger-title" class="text-base font-bold tracking-tight text-danger">Eliminar el negocio</h2>
        <p class="text-sm text-muted mt-1">
          El negocio queda suspendido: nadie podrá entrar y se cierran todas las sesiones abiertas. Los datos no se
          borran (ventas, inventario, clientes); para recuperarlo hay que pedirlo a soporte.
        </p>
        <div class="mt-3">
          <app-button label="Eliminar negocio…" icon="pi pi-trash" severity="danger" [outlined]="true" (clicked)="openClose()" />
        </div>
      </section>
    }

    <app-form-dialog [(visible)]="closeOpen" header="Eliminar el negocio" width="30rem" submitLabel="Eliminar negocio"
                     submitIcon="pi pi-trash" [destructive]="true" [dirty]="closeName.length > 0 || closePassword.length > 0"
                     [invalidMessage]="closeInvalid()" [save]="closeRequest" successMessage="Negocio eliminado"
                     (saved)="afterClose()"
                     description="Para confirmar, escribe el nombre del negocio y tu contraseña. Tendrás que volver a iniciar sesión.">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <label for="close-name" class="text-sm font-medium">Nombre del negocio</label>
          <input appInput id="close-name" autocomplete="off" [(ngModel)]="closeName" [placeholder]="tradeName() ?? ''" />
          <small class="text-muted">Escribe: <strong>{{ tradeName() }}</strong></small>
        </div>
        <div class="flex flex-col gap-1">
          <label for="close-password" class="text-sm font-medium">Tu contraseña</label>
          <input appInput id="close-password" type="password" autocomplete="current-password" [(ngModel)]="closePassword" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="close-reason" class="text-sm font-medium">Motivo (opcional)</label>
          <input appInput id="close-reason" maxlength="300" [(ngModel)]="closeReason" placeholder="Cerré el local" />
        </div>
      </div>
    </app-form-dialog>
  `,
  styles: `
    .plans-cta {
      display: flex; align-items: center; gap: 0.875rem; padding: 0.875rem 1rem; border-radius: 1rem;
      color: var(--xaska-panel-fg); background: linear-gradient(135deg, var(--aska-cta-from), var(--aska-cta-to));
      box-shadow: 0 10px 24px var(--aska-shadow); transition: transform 0.15s ease;
    }
    .plans-cta:hover, .plans-cta:focus-visible { transform: translateY(-1px); }
    .plans-cta-icon { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 0.75rem;
      background: var(--xaska-panel-tile); color: var(--aska-amber); }
    .plans-cta-sub { color: var(--xaska-panel-muted); }
    .save-bar { position: sticky; padding: 0.625rem 0.75rem; border-radius: 1rem; background: var(--surface);
      border: 1px solid var(--surface-border); box-shadow: var(--elevation-card); }
    .settings-chip { padding: 0.375rem 0.875rem; min-height: 2.25rem; border-radius: 9999px; font-size: 0.875rem;
      font-weight: 600; background: var(--brand-soft); color: var(--brand-soft-text); }
    .settings-chip:hover { filter: brightness(0.97); }
    .reminder-var { padding: 0.125rem 0.625rem; border-radius: 9999px; font: 600 0.8125rem/1.5rem ui-monospace, monospace;
      background: var(--brand-soft); color: var(--brand-soft-text); transition: transform var(--ui-duration) ease; }
    .reminder-var:hover:not(:disabled) { transform: var(--ui-lift); }
    .reminder-var:active:not(:disabled) { transform: var(--ui-press); }
    .reminder-var:disabled { opacity: 0.6; cursor: default; }
  `,
})
export class SettingsComponent implements OnInit {
  protected readonly headerPlaceholder = 'NIT: 900.123.456-7\nCalle 10 # 5-20, Centro\nCel: 300 123 4567';
  private readonly api = inject(OrganizationApi);
  private readonly subscriptionApi = inject(SubscriptionApi);
  private readonly messages = inject(ToastService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly formatDate = formatDate;
  protected readonly cop = formatCop;

  protected readonly canEdit = computed(() => this.auth.hasPermission('settings:manage'));
  /** Resumen del día de Aska (decisión 299): con Aska. */
  protected readonly canDigest = computed(() => this.canEdit() && this.auth.hasPermission('ai:ask'));
  protected readonly hasQuotes = computed(() => this.auth.hasPermission('module:quotes'));
  protected readonly hasCredit = computed(() => this.auth.hasPermission('module:credit'));
  protected readonly reminderVariables = REMINDER_VARIABLES;
  protected readonly maxReminder = MAX_REMINDER;
  protected readonly hasTables = computed(() => this.auth.hasPermission('module:tables'));
  protected readonly hasMedicines = computed(() => this.auth.hasPermission('module:medicines'));
  /** Impresión directa (decisión 288: según el plan). */
  protected readonly canDirectPrint = computed(() => this.auth.hasPermission('plan:direct-print'));
  protected readonly included = includedText;
  /** Solo el dueño puede eliminar (cerrar) el negocio; el backend lo vuelve a comprobar. */
  protected readonly isOwner = computed(() => this.auth.currentTenant()?.owner === true);
  protected readonly tradeName = computed(() => this.auth.currentTenant()?.tradeName ?? null);
  protected closeOpen = false;
  protected closeName = '';
  protected closePassword = '';
  protected closeReason = '';
  protected readonly timezones = TIMEZONES;
  protected readonly dayStartHours = DAY_START_HOURS;
  protected timezoneLabel(zone: string): string {
    return TIMEZONE_LABEL[zone] ?? zone;
  }
  protected readonly saving = signal(false);
  protected readonly sub = signal<Subscription | null>(null);
  protected readonly index = computed(() => settingsIndex({
    subscription: this.sub() !== null, quotes: this.hasQuotes(), credit: this.hasCredit(), tables: this.hasTables(),
    medicines: this.hasMedicines(), canEdit: this.canEdit(), digest: this.canDigest(),
    directPrint: this.canDirectPrint(), owner: this.isOwner(),
  }));

  protected readonly form = inject(FormBuilder).nonNullable.group({
    allowNegativeStock: [false],
    pricesIncludeTax: [true],
    costsIncludeTax: [true],
    timezone: ['America/Bogota', Validators.required],
    currency: ['COP', Validators.required],
    maxDiscountPercent: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    receiptHeader: ['', [Validators.maxLength(500), maxLines(8)]],
    receiptFooter: ['', Validators.maxLength(500)],
    cashCloseEmail: [true],
    quoteValidityDays: [15, [Validators.required, Validators.min(1), Validators.max(365)]],
    quoteTerms: ['', Validators.maxLength(1000)],
    tipPercent: [10, [Validators.required, Validators.min(0), Validators.max(20)]],
    expiryAlertMonths: [3, [Validators.required, Validators.min(1), Validators.max(12)]],
    dayStartHour: [0, [Validators.required, Validators.min(0), Validators.max(11)]],
    categoryPanel: [true],
    creditReminder: [DEFAULT_REMINDER, Validators.maxLength(MAX_REMINDER)],
  });
  private readonly reminderText = toSignal(this.form.controls.creditReminder.valueChanges,
    { initialValue: DEFAULT_REMINDER });
  /** El mensaje con datos de ejemplo (nunca de un cliente real). */
  protected readonly reminderPreview = computed(() => reminderMessage(
    { name: 'María Rodríguez', balance: 45000, oldestDebtAt: new Date(Date.now() - 12 * 86_400_000).toISOString() },
    this.tradeName() || 'Tu negocio', this.reminderText() || DEFAULT_REMINDER));
  protected readonly reminderIsDefault = computed(() => isDefaultReminder(this.reminderText()));

  ngOnInit(): void {
    this.api.settings().subscribe((settings) => {
      this.form.reset(this.toForm(settings));
      // Decisión 331: el aviso de Inicio trae aquí (#encabezado) para escribir el encabezado.
      if (globalThis.location?.hash === '#encabezado') {
        setTimeout(() => globalThis.document?.getElementById('encabezado')?.scrollIntoView({ block: 'center' }));
      }
    });
    this.subscriptionApi.current().subscribe({
      next: (s) => this.sub.set(s),
      error: () => { /* ignore */ }
    });
  }

  protected statusLabel(status: SubscriptionStatus): string {
    switch (status) {
      case 'TRIAL': return 'Prueba gratis';
      case 'ACTIVE': return 'Activa';
      case 'PAST_DUE': return 'Vencida, en gracia';
      case 'EXPIRED': return 'Vencida';
    }
  }

  save(): void {
    this.saving.set(true);
    const value = this.form.getRawValue();
    // El de siempre se guarda vacío: así sigue cambiando con la app y omite la fecha si no se sabe.
    this.api.updateSettings({ ...value, creditReminder: isDefaultReminder(value.creditReminder) ? '' : value.creditReminder })
      .subscribe({
      next: (settings) => {
        this.saving.set(false);
        this.form.reset(this.toForm(settings));
        this.messages.add({ severity: 'success', summary: 'Ajustes guardados' });
      },
      error: () => this.saving.set(false),
    });
  }

  /** Vacío en el servidor = el mensaje de siempre, que se muestra escrito para poder editarlo. */
  private toForm(settings: BusinessSettings):
    BusinessSettings & { creditReminder: string; costsIncludeTax: boolean; dayStartHour: number; categoryPanel: boolean } {
    return { ...settings, creditReminder: settings.creditReminder?.trim() || DEFAULT_REMINDER,
      costsIncludeTax: settings.costsIncludeTax !== false, dayStartHour: settings.dayStartHour ?? 0,
      categoryPanel: settings.categoryPanel !== false };
  }

  protected insertVariable(box: HTMLTextAreaElement, key: string): void {
    const control = this.form.controls.creditReminder;
    const text = control.value;
    const start = box.selectionStart ?? text.length;
    const end = box.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + key + text.slice(end)).slice(0, MAX_REMINDER);
    control.setValue(next);
    control.markAsDirty();
    box.focus();
    const caret = Math.min(start + key.length, next.length);
    setTimeout(() => box.setSelectionRange(caret, caret));
  }

  protected restoreReminder(): void {
    this.form.controls.creditReminder.setValue(DEFAULT_REMINDER);
    this.form.controls.creditReminder.markAsDirty();
  }

  /** Salta a una parte de la página desde el índice (decisión 389). */
  protected goTo(id: string): void {
    globalThis.document?.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  openClose(): void {
    this.closeName = '';
    this.closePassword = '';
    this.closeReason = '';
    this.closeOpen = true;
  }

  protected closeInvalid(): string | null {
    if (!confirmsName(this.closeName, this.tradeName())) {
      return 'Escribe el nombre del negocio tal como aparece.';
    }
    return this.closePassword ? null : 'Escribe tu contraseña.';
  }

  protected readonly closeRequest = (): Observable<void> => {
    const tenantId = this.auth.tenantId();
    if (!tenantId) {
      throw new Error('Sin negocio');
    }
    return this.auth.closeTenant(tenantId, this.closeName.trim(), this.closePassword, this.closeReason.trim() || null);
  };

  /** Las sesiones del negocio quedaron cerradas: se vuelve a iniciar sesión. */
  afterClose(): void {
    this.closePassword = '';
    this.auth.logout().subscribe(() => void this.router.navigate(['/login']));
  }
}
