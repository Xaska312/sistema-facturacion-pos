import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { clearStartPlan, rememberStartPlan } from '../billing/start-plan';
import { BillingApi } from '../../core/api/billing.api';
import { ToastService } from '../../shared/ui/toast.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { PasswordComponent } from '../../shared/ui/password.component';
import { AuthService } from '../../core/auth/auth.service';
import { problemMessage } from '../../core/errors/problem';
import { safeReturnUrl } from '../../core/auth/return-url';
import { LEGAL_OWNER } from '../legal/legal-content';
import { AuthLayoutComponent } from '../../shared/layout/auth-layout.component';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, ButtonComponent, AppInputDirective, PasswordComponent, AuthLayoutComponent],
  template: `
    <app-auth-layout width="md">
      <form [formGroup]="form" (ngSubmit)="submit()"
            class="card p-6 sm:p-8 flex flex-col gap-4">
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Crear cuenta</h1>
        <!-- Decisión 346: quien llega desde "Probar gratis" (xaska.co) ve de entrada que la prueba es gratis. -->
        <p class="trial-note" role="note">
          <i class="pi pi-gift" aria-hidden="true"></i>
          <span><strong>Pruébalo gratis {{ trialDays() }} días</strong> con todo incluido. Sin tarjeta ni permanencia:
            pagas después solo si te sirve.</span>
        </p>

        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Nombre completo</span>
          <input appInput formControlName="fullName" autocomplete="name" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Correo</span>
          <input appInput type="email" formControlName="email" autocomplete="email" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Celular con WhatsApp <span class="text-muted font-normal">(opcional)</span></span>
          <input appInput formControlName="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="300 123 4567"
                 aria-describedby="register-phone-help" />
          <!-- Revisión del 23 nov: sin celular, XASKA no puede escribirle por WhatsApp para ayudarle a empezar. -->
          <small id="register-phone-help" class="text-xs text-muted">Te recomendamos dejarlo: así te ayudamos a
            empezar y te damos soporte por WhatsApp. No lo usamos para publicidad.</small>
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium">Contraseña</span>
          <app-password formControlName="password" [toggleMask]="true" autocomplete="new-password"
                      styleClass="w-full" inputStyleClass="w-full"
                      promptLabel="Mínimo 10 caracteres, con letras y números" />
        </label>

        <label class="flex items-start gap-3 text-sm leading-snug cursor-pointer">
          <input type="checkbox" formControlName="acceptTerms" class="size-5 mt-0.5 shrink-0 accent-brand"
                 aria-describedby="accept-terms-help" />
          <span>
            Acepto los <a routerLink="/terminos" target="_blank" class="text-brand hover:underline">Términos y Condiciones</a>
            y autorizo el tratamiento de mis datos según la
            <a routerLink="/privacidad" target="_blank" class="text-brand hover:underline">Política de Tratamiento de Datos</a>.
          </span>
        </label>
        <small id="accept-terms-help" class="text-xs text-muted -mt-2">
          Puedes conocer, actualizar o pedir que se borren tus datos escribiendo a {{ owner.email }}.
        </small>

        @if (error()) {
          <p class="text-sm text-danger" role="alert">{{ error() }}</p>
        }

        <app-button type="submit" label="Registrarme" [loading]="loading()" [disabled]="form.invalid" styleClass="w-full" />
        <p class="text-sm text-center">
          ¿Ya tienes cuenta? <a routerLink="/login" [queryParams]="returnUrl ? { returnUrl: returnUrl } : {}"
                                class="text-brand hover:underline">Inicia sesión</a>
        </p>
        <a routerLink="/precios" class="text-sm text-center font-semibold text-brand hover:underline">
          <i class="pi pi-tag text-xs mr-1" aria-hidden="true"></i>Ver planes y precios
        </a>
      </form>
    </app-auth-layout>
  `,
  styles: `
    .trial-note { display: flex; gap: 0.625rem; align-items: flex-start; padding: 0.75rem 0.875rem; border-radius: 0.875rem;
      font-size: 0.875rem; background: var(--success-soft); color: var(--success-soft-text); }
    .trial-note .pi { margin-top: 0.125rem; color: var(--success); }
  `,
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly messages = inject(ToastService);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly returnUrl = safeReturnUrl(this.query.get('returnUrl'));

  /** Días de la prueba gratis (los de la consola); 14 mientras responde. */
  protected readonly trialDays = signal(14);

  constructor() {
    // Viene de "Planes y precios" con un plan elegido: se propone al crear el negocio (decisión 303). Sin plan (por
    // ejemplo desde "Probar gratis" en xaska.co) se olvida uno elegido antes: el negocio empieza con la prueba (346).
    if (this.query.get('plan')) {
      rememberStartPlan(this.query.get('plan'), this.query.get('ciclo'));
    } else {
      clearStartPlan();
    }
    inject(BillingApi).pricing().subscribe({ next: (p) => this.trialDays.set(p.trialDays), error: () => undefined });
  }
  protected readonly owner = LEGAL_OWNER;

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(FormBuilder).nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(150)]],
    email: [this.query.get('email') ?? '', [Validators.required, Validators.email]],
    phone: [''],
    password: ['', [Validators.required, Validators.minLength(10), Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d).+$/)]],
    acceptTerms: [false, Validators.requiredTrue],
  });

  submit(): void {
    if (this.form.invalid) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    const value = this.form.getRawValue();
    this.auth.register({ ...value, phone: value.phone || null }).subscribe({
      next: () => {
        // Decisión 385: entra de una vez con lo que acaba de escribir (antes volvía al inicio de sesión vacío).
        this.auth.login(value.email, value.password).subscribe({
          next: () => {
            this.messages.add({
              severity: 'success',
              summary: 'Cuenta creada',
              detail: `Te enviamos un correo a ${value.email} para confirmarlo.`,
              life: 8000,
            });
            void this.router.navigateByUrl(this.returnUrl ?? '/negocios/nuevo');
          },
          error: () => {
            this.messages.add({
              severity: 'success',
              summary: 'Cuenta creada',
              detail: `Te enviamos un correo a ${value.email} para confirmarlo. Ya puedes iniciar sesión.`,
              life: 8000,
            });
            void this.router.navigate(['/login'], { queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : {} });
          },
        });
      },
      error: (err: unknown) => {
        this.error.set(problemMessage(err));
        this.loading.set(false);
      },
    });
  }
}
