import { clearReferral, normalizeReferral, readReferral } from '../billing/referral-code';
import { HttpClient } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '../../shared/ui/button.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { BusinessType, CreateTenantRequest } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/errors/problem';
import { VerifyEmailBannerComponent } from '../auth/verify-email-banner.component';
import { businessSlug } from './slugify';
import { AuthLayoutComponent } from '../../shared/layout/auth-layout.component';
import { BusinessTypePickerComponent } from '../../shared/business-type-picker.component';
import { BillingApi, BillingPlan } from '../../core/api/billing.api';
import { formatCop } from '../../shared/money';
import { StartPlan, clearStartPlan, readStartPlan, rememberStartPlan } from '../billing/start-plan';

/** 403 del backend al crear un negocio sin haber confirmado el correo. */
export function isEmailNotVerified(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 403
    && (error.error as { code?: unknown } | null)?.code === 'EMAIL_NOT_VERIFIED';
}

function isUnprocessable(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 422;
}

/** El plan elegido en "Planes y precios": de la dirección (con sesión) o recordado desde el registro. */
function startPlanFrom(query: ParamMap): StartPlan | null {
  rememberStartPlan(query.get('plan'), query.get('ciclo'));
  return readStartPlan();
}

export function isActivationCodeRequired(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 422
    && (error.error as { code?: unknown } | null)?.code === 'ACTIVATION_CODE_REQUIRED';
}

/**
 * Crear el negocio en un solo paso (decisión 385): nombre y tipo (Comercio, Servicios, Restaurante o Droguería,
 * decisiones 267 y 287). La prueba gratis va por defecto; pagar ya, el código de activación, el de invitación y la
 * razón social quedan detrás de un enlace. El identificador sale del nombre.
 */
@Component({
  selector: 'app-create-tenant',
  imports: [ReactiveFormsModule, RouterLink, ButtonComponent, AppInputDirective, VerifyEmailBannerComponent,
    AuthLayoutComponent, BusinessTypePickerComponent],
  styles: `
    .start { display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.75rem 0.875rem; border-radius: 0.875rem;
      border: 1.5px solid var(--color-line); cursor: pointer; }
    .start input { margin-top: 0.25rem; }
    .start-on { border-color: var(--aska); background: var(--aska-soft); }
    .free-tag { padding: 0.0625rem 0.5rem; border-radius: 9999px; font-size: 0.75rem; font-weight: 700;
      background: var(--success-soft); color: var(--success-soft-fg); }
  `,
  template: `
    <app-auth-layout width="lg">
      <section class="card p-6 sm:p-8 flex flex-col gap-4">
        <header>
          <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Crea tu negocio</h1>
          <p class="text-sm text-muted mt-1">Solo el nombre y qué vendes. Lo demás lo cambias después en Ajustes.</p>
        </header>

        <app-verify-email-banner />

        <form [formGroup]="form" class="flex flex-col gap-4" (ngSubmit)="create()">
          <label class="flex flex-col gap-1">
            <span class="text-sm font-medium">Nombre del negocio</span>
            <input appInput formControlName="tradeName" placeholder="Ej.: Minimercado La Esquina" />
            <small class="text-muted">El que ven tus clientes; sale en el tiquete.</small>
          </label>
          <div class="flex flex-col gap-2">
            <span id="type-label" class="text-sm font-medium">¿Qué tipo de negocio es?</span>
            <app-business-type-picker [value]="type()" labelledBy="type-label" (pick)="type.set($event.code)" />
          </div>

          <!-- Cómo empezar (decisión 303): la prueba gratis va por defecto; pagar o el código, si los pide (decisión 385). -->
          @if (trialAvailable() && mode() === 'trial' && !moreOpen()) {
            <p class="start start-on text-sm" role="note">
              <span><span class="flex flex-wrap items-center gap-2 font-semibold">Empiezas con {{ trialDays() }} días gratis
                  <span class="free-tag">Hoy pagas $0</span></span>
                <span class="block text-xs text-muted">Con todo incluido, sin tarjeta. Al terminar decides si pagas.</span>
                @if (chosenPlanName(); as plan) {
                  <span class="block text-xs text-success mt-1">Elegiste el plan {{ plan }}: lo pruebas gratis y lo pagas solo si te sirve.</span>
                }</span>
            </p>
          }
          @if (!moreOpen()) {
            <button type="button" class="self-start text-sm text-brand hover:underline" (click)="moreOpen.set(true)">
              Tengo un código, quiero pagar ya o escribir la razón social
            </button>
          } @else {
            <fieldset class="flex flex-col gap-2">
              <legend class="text-sm font-medium mb-1">¿Cómo quieres empezar?</legend>
              @if (!trialAvailable()) {
                <!-- Decisión 346: explicar por qué no sale la prueba en lugar de esconderla sin más. -->
                <p class="text-sm text-muted" role="note">Esta cuenta ya usó su prueba gratis (hay una por cuenta).
                  Puedes pagar con Bre-B o usar un código de activación.</p>
              }
              @if (trialAvailable()) {
                <label class="start" [class.start-on]="mode() === 'trial'">
                  <input type="radio" name="start" [checked]="mode() === 'trial'" (change)="setMode('trial')" />
                  <span><span class="flex flex-wrap items-center gap-2 font-semibold">Probar gratis {{ trialDays() }} días
                      <span class="free-tag">Hoy pagas $0</span></span>
                    <span class="block text-xs text-muted">Con todo incluido, sin tarjeta. Al terminar decides si pagas; si no, no se cobra nada.</span></span>
                </label>
              }
              <label class="start" [class.start-on]="mode() === 'pay'">
                <input type="radio" name="start" [checked]="mode() === 'pay'" (change)="setMode('pay')" />
                <span><span class="block font-semibold">Pagar ya con Bre-B</span>
                  <span class="block text-xs text-muted">Eliges tu plan y pagas desde la app de tu banco.
                    @if (trialAvailable()) { Mientras lo aprobamos, usas la prueba gratis. } @else { Lo activamos al aprobar tu pago. }</span></span>
              </label>
              <label class="start" [class.start-on]="mode() === 'code'">
                <input type="radio" name="start" [checked]="mode() === 'code'" (change)="setMode('code')" />
                <span><span class="block font-semibold">Tengo un código de activación</span>
                  <span class="block text-xs text-muted">El que te dimos al contratar tu plan.</span></span>
              </label>
            </fieldset>
            @if (mode() === 'pay') {
              <label class="flex flex-col gap-1">
                <span class="text-sm font-medium">Plan</span>
                <select class="border border-line rounded-[10px] px-3 min-h-11 bg-surface" [value]="payPlan()"
                        (change)="payPlan.set($any($event.target).value)">
                  @for (p of plans(); track p.code) {
                    <option [value]="p.code">{{ p.name }} · {{ cop(p.monthlyPrice) }}/mes · {{ cop(p.annualPrice) }}/año</option>
                  }
                </select>
                <small class="text-muted">Al crear el negocio te llevamos a pagar; ahí eliges mensual o anual y si agregas Aska.
                  <a routerLink="/precios" class="underline">Ver qué incluye cada plan</a></small>
              </label>
            }
            @if (mode() === 'code') {
              <label class="flex flex-col gap-1">
                <span class="text-sm font-medium">Código de activación</span>
                <input appInput formControlName="activationCode" id="activationCode" maxlength="40" placeholder="XXXX-XXXX-XXXX"
                       (input)="activationCodeError.set(null)"
                       autocomplete="off" [attr.aria-invalid]="activationCodeError() ? true : null" />
              </label>
            }
            <!-- Decisión 312: código de invitación (llega en el enlace; se puede escribir). -->
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Código de invitación <span class="text-muted font-normal">(opcional)</span></span>
              <input appInput formControlName="referralCode" id="referralCode" maxlength="20" placeholder="ESQUIN-7KQ"
                     class="uppercase" autocomplete="off" (input)="referralError.set(null)"
                     [attr.aria-invalid]="referralError() ? true : null" />
              @if (referralError()) {
                <small class="text-danger font-medium">{{ referralError() }}</small>
              } @else if (form.controls.referralCode.value.trim()) {
                <small class="text-muted">Te invitaron: en la prueba gratis tienes Aska incluida.</small>
              }
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Razón social <span class="text-muted font-normal">(opcional)</span></span>
              <input appInput formControlName="legalName" placeholder="Si la dejas vacía, usamos el nombre del negocio" />
            </label>
          }
          @if (activationCodeError()) {
            <small class="text-danger font-medium" id="start-error">{{ activationCodeError() }}</small>
          }
          @if (error()) {
            <small class="text-danger font-medium" role="alert">{{ error() }}</small>
          }
          <div class="flex justify-between mt-2">
            <a routerLink="/negocios" class="self-center text-sm text-muted hover:underline">Cancelar</a>
            <app-button type="submit" label="Crear negocio" [loading]="saving()" [disabled]="form.invalid || !verified()" />
          </div>
        </form>
      </section>
    </app-auth-layout>
  `,
})
export class CreateTenantComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly billing = inject(BillingApi);

  readonly trialDays = signal(14);
  /** Esta cuenta aún tiene su prueba gratis (decisión 303). */
  readonly trialAvailable = signal(true);
  readonly mode = signal<'trial' | 'pay' | 'code'>('trial');
  readonly plans = signal<BillingPlan[]>([]);
  readonly payPlan = signal('');
  /** El plan que eligió en "Planes y precios", para decirle que también empieza gratis. */
  protected readonly chosenPlanName = computed(() => {
    const wanted = this.startPlan?.plan;
    return this.trialAvailable() && this.mode() === 'trial' && wanted
      ? this.plans().find((p) => p.code === wanted)?.name ?? null : null;
  });
  private readonly startPlan = startPlanFrom(inject(ActivatedRoute).snapshot.queryParamMap);

  /** Opciones menos comunes (pagar ya, código, invitación, razón social), escondidas al empezar (decisión 385). */
  readonly moreOpen = signal(readReferral() !== '');
  readonly error = signal<string | null>(null);
  readonly type = signal<BusinessType>('RETAIL');
  readonly saving = signal(false);
  readonly activationCodeError = signal<string | null>(null);

  /** Sin el correo confirmado el backend no deja crear el negocio (403 EMAIL_NOT_VERIFIED). */
  readonly verified = computed(() => this.auth.user()?.emailVerified !== false);

  readonly form = inject(FormBuilder).nonNullable.group({
    tradeName: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]],
    legalName: ['', [Validators.maxLength(200)]],
    activationCode: ['', [Validators.maxLength(40)]],
    referralCode: [readReferral(), [Validators.maxLength(20)]],
  });
  readonly referralError = signal<string | null>(null);

  constructor() {
    this.http.get<{ trialDays: number; trialAvailable: boolean }>('/api/v1/tenants/signup-terms')
      .subscribe({
        next: (terms) => {
          this.trialDays.set(terms.trialDays);
          this.trialAvailable.set(terms.trialAvailable);
          if (!terms.trialAvailable && this.mode() === 'trial') {
            this.setMode('pay');
            this.moreOpen.set(true);
          }
        },
        error: () => undefined,
      });
    this.billing.pricing().subscribe({
      next: (p) => {
        this.plans.set(p.plans);
        const wanted = this.startPlan?.plan;
        this.payPlan.set(p.plans.some((x) => x.code === wanted) ? wanted! : (p.plans[1] ?? p.plans[0])?.code ?? '');
        // Decisión 365: aunque haya elegido un plan en "Planes y precios", empieza con la prueba gratis (la gente creía
        // que tenía que pagar para crear el negocio). El plan queda elegido para cuando quiera pagar.
      },
      error: () => undefined,
    });
  }

  setMode(mode: 'trial' | 'pay' | 'code'): void {
    this.mode.set(mode);
    this.activationCodeError.set(null);
    const code = this.form.controls.activationCode;
    code.setValidators(mode === 'code' ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]
      : [Validators.maxLength(40)]);
    code.updateValueAndValidity();
  }

  protected cop(v: number | null): string {
    return formatCop(v);
  }

  /**
   * Crea el negocio en un solo paso (decisión 385). El identificador sale del nombre sin preguntarlo; si ya existe,
   * se prueba otra vez con unos números al final.
   */
  create(attempt = 0): void {
    if (this.form.invalid || !this.verified() || (this.saving() && attempt === 0)) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.activationCodeError.set(null);
    const value = this.form.getRawValue();
    const mode = this.mode();
    const code = mode === 'code' ? value.activationCode.trim() : '';
    const referral = normalizeReferral(value.referralCode);
    this.referralError.set(null);
    const tradeName = value.tradeName.trim();
    const payload: CreateTenantRequest = {
      tradeName,
      legalName: value.legalName.trim() || tradeName,
      slug: businessSlug(tradeName, attempt === 0 ? '' : String(100 + Math.floor(Math.random() * 900))),
      businessType: this.type(),
      ...(code ? { activationCode: code } : {}),
      ...(mode === 'pay' ? { payNow: true } : {}),
      ...(referral ? { referralCode: referral } : {}),
    };

    this.auth.createTenant(payload).subscribe({
      next: (tenant) =>
        this.auth.selectTenant(tenant.id).subscribe({
          next: () => {
            const annual = this.startPlan?.annual === true;
            clearStartPlan();
            clearReferral();
            void (mode === 'pay'
              ? this.router.navigate(['/app/planes'], { queryParams: { plan: this.payPlan(), ciclo: annual ? 'anual' : 'mensual' } })
              : this.router.navigate(['/app']));
          },
          error: () => void this.router.navigate(['/negocios']),
        }),
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 409 && attempt < 3) {
          // El identificador ya lo usa otro negocio: se intenta con otro, sin molestar a la persona.
          this.create(attempt + 1);
          return;
        }
        this.saving.set(false);
        if (isEmailNotVerified(err)) {
          // La sesión decía "confirmado" pero el servidor no: refresca la cuenta para mostrar el aviso.
          this.auth.reloadUser().subscribe();
          return;
        }
        if (referral && isUnprocessable(err) && /invitaci/i.test(problemMessage(err))) {
          // Decisión 312: el código de invitación no sirve; el aviso va junto al campo.
          this.referralError.set(problemMessage(err));
          this.moreOpen.set(true);
          setTimeout(() => document.getElementById('referralCode')?.focus());
          return;
        }
        if (isActivationCodeRequired(err) || (code !== '' && isUnprocessable(err))) {
          // Sin prueba gratis disponible o código no válido: vuelve al paso 1 con el aviso junto al código (fase 8b).
          this.activationCodeError.set(problemMessage(err));
          this.moreOpen.set(true);
          setTimeout(() => (document.getElementById('activationCode') ?? document.getElementById('start-error'))?.focus());
          return;
        }
        this.error.set(problemMessage(err));
      },
    });
  }
}
