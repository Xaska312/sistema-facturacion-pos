import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WaAlertEvents, WaAlertsView, WhatsAppApi } from '../../core/api/whatsapp.api';
import { ButtonComponent } from '../../shared/ui/button.component';
import { AppInputDirective } from '../../shared/ui/input.directive';
import { ToastService } from '../../shared/ui/toast.service';
import { waLocalPhone } from './wa-alerts';

/** Horas para el silencio del WhatsApp, como se leen en Colombia. */
const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: h === 0 ? '12:00 a. m.' : h < 12 ? `${h}:00 a. m.` : h === 12 ? '12:00 p. m.' : `${h - 12}:00 p. m.`,
}));

/**
 * Avisos de la línea de atención (decisión 391): de qué y por dónde le avisan a quien entra a la consola. El correo y
 * el WhatsApp quedan en su cuenta; los avisos del navegador, en este equipo.
 */
@Component({
  selector: 'app-wa-alerts-panel',
  imports: [FormsModule, ButtonComponent, AppInputDirective],
  template: `
    <section class="card p-4 md:p-5 flex flex-col gap-4 max-w-2xl" aria-labelledby="wa-alerts-title">
      <div>
        <h2 id="wa-alerts-title" class="text-base font-extrabold tracking-tight">Avisos de la línea</h2>
        <p class="text-sm text-muted">Te avisamos cuando alguien escribe al WhatsApp de XASKA o al chat de xaska.co. El
          correo de siempre a soporte sigue llegando.</p>
      </div>

      <fieldset class="flex flex-col gap-2">
        <legend class="text-sm font-bold mb-1">¿De qué te avisamos?</legend>
        @for (o of eventOptions; track o.value) {
          <label class="flex items-start gap-2">
            <input type="radio" name="wa-events" class="mt-1" [value]="o.value" [ngModel]="events()"
                   (ngModelChange)="events.set($event)" />
            <span><span class="font-medium">{{ o.label }}</span>
              <span class="block text-xs text-muted">{{ o.hint }}</span></span>
          </label>
        }
      </fieldset>

      <fieldset class="flex flex-col gap-3" [disabled]="events() === 'OFF'">
        <legend class="text-sm font-bold mb-1">¿Por dónde?</legend>
        <label class="flex items-start gap-2">
          <input type="checkbox" class="mt-1" [ngModel]="email()" (ngModelChange)="email.set($event)" />
          <span><span class="font-medium">Correo</span>
            <span class="block text-xs text-muted">Al correo con que entras a XASKA.</span></span>
        </label>
        <label class="flex items-start gap-2">
          <input type="checkbox" class="mt-1" [ngModel]="whatsapp()" (ngModelChange)="whatsapp.set($event)" />
          <span><span class="font-medium">WhatsApp a mi celular</span>
            <span class="block text-xs text-muted">Desde el número de XASKA, con la plantilla {{ view()?.template }}
              aprobada en Meta. Cada aviso tiene un costo pequeño de Meta.</span></span>
        </label>
        @if (whatsapp()) {
          <div class="grid gap-3 md:grid-cols-2 pl-6">
            <label class="flex flex-col gap-1">
              <span class="text-sm font-medium">Tu celular personal</span>
              <input appInput inputmode="tel" maxlength="20" placeholder="300 123 4567" [ngModel]="phone()"
                     (ngModelChange)="phone.set($event)" />
              <small class="text-muted">No el 324: esa es la línea que atiende Aska.</small>
            </label>
            <div class="flex flex-col gap-1">
              <span class="text-sm font-medium" id="wa-quiet">No avisar por WhatsApp entre</span>
              <div class="flex items-center gap-2" role="group" aria-labelledby="wa-quiet">
                <select class="border rounded px-2 py-2 flex-1" aria-label="Desde" [ngModel]="quietFrom()"
                        (ngModelChange)="quietFrom.set($event)">
                  <option [ngValue]="null">Sin silencio</option>
                  @for (h of hours; track h.value) {
                    <option [ngValue]="h.value">{{ h.label }}</option>
                  }
                </select>
                <span class="text-sm">y</span>
                <select class="border rounded px-2 py-2 flex-1" aria-label="Hasta" [ngModel]="quietTo()"
                        (ngModelChange)="quietTo.set($event)" [disabled]="quietFrom() === null">
                  @for (h of hours; track h.value) {
                    <option [ngValue]="h.value">{{ h.label }}</option>
                  }
                </select>
              </div>
              <small class="text-muted">Por ejemplo, de 10:00 p. m. a 7:00 a. m. El correo llega igual.</small>
            </div>
          </div>
          @if (view() && !view()!.sends) {
            <p class="text-sm rounded-xl px-3 py-2 bg-warning-soft text-warning-soft-fg" role="status">
              WhatsApp no está configurado en el servidor: los avisos por WhatsApp no van a salir.</p>
          }
        }
        <label class="flex items-start gap-2">
          <input type="checkbox" class="mt-1" [ngModel]="browser()" (ngModelChange)="toggleBrowser($event)" />
          <span><span class="font-medium">En este navegador, con la consola abierta</span>
            <span class="block text-xs text-muted">Un sonido y una notificación del computador. Se guarda solo en este
              equipo.</span></span>
        </label>
      </fieldset>

      <div class="flex flex-wrap justify-end gap-2">
        <app-button label="Enviarme un aviso de prueba" severity="secondary" [text]="true" [loading]="testing()"
                    [disabled]="saving() || dirty()" (clicked)="test()" />
        <app-button label="Guardar avisos" [loading]="saving()" [disabled]="!dirty()" (clicked)="save()" />
      </div>
    </section>
  `,
})
export class WaAlertsPanelComponent {
  private readonly api = inject(WhatsAppApi);
  private readonly toast = inject(ToastService);

  readonly view = input<WaAlertsView | null>(null);
  readonly browserOn = input(false);
  readonly saved = output<WaAlertsView>();
  readonly browserChange = output<boolean>();

  protected readonly hours = HOURS;
  protected readonly eventOptions: { value: WaAlertEvents; label: string; hint: string }[] = [
    { value: 'HANDOFF', label: 'Solo cuando necesitan a una persona',
      hint: 'Aska pasó la conversación a una persona, o el cliente escribió de nuevo a quien lo atiende.' },
    { value: 'ALL', label: 'También cada conversación nueva',
      hint: 'Cada persona que escribe por primera vez (o vuelve después de cerrarse), aunque la atienda Aska.' },
    { value: 'OFF', label: 'No avisarme', hint: 'Solo el correo de siempre a soporte.' },
  ];

  protected readonly events = signal<WaAlertEvents>('HANDOFF');
  protected readonly email = signal(false);
  protected readonly whatsapp = signal(false);
  protected readonly phone = signal('');
  protected readonly quietFrom = signal<number | null>(null);
  protected readonly quietTo = signal<number | null>(7);
  protected readonly browser = signal(false);
  protected readonly saving = signal(false);
  protected readonly testing = signal(false);

  constructor() {
    effect(() => {
      const v = this.view();
      if (v) {
        this.fill(v);
      }
    });
    effect(() => this.browser.set(this.browserOn()));
  }

  protected dirty(): boolean {
    const p = this.view()?.prefs;
    if (!p) {
      return false;
    }
    return p.events !== this.events() || p.email !== this.email() || p.whatsapp !== this.whatsapp()
      || waLocalPhone(p.whatsappPhone) !== this.phone().trim() || p.quietFrom !== this.quietFrom()
      || (this.quietFrom() !== null && p.quietTo !== this.quietTo());
  }

  protected async toggleBrowser(on: boolean): Promise<void> {
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Algunos navegadores no la piden: queda el sonido.
      }
    }
    this.browser.set(on);
    this.browserChange.emit(on);
  }

  protected save(): void {
    this.saving.set(true);
    const from = this.quietFrom();
    this.api.saveAlerts({
      events: this.events(), email: this.email(), whatsapp: this.whatsapp(),
      whatsappPhone: this.phone().trim() || null,
      quietFrom: from, quietTo: from === null ? null : this.quietTo(),
    }).subscribe({
      next: (v) => {
        this.saving.set(false);
        this.fill(v);
        this.saved.emit(v);
        this.toast.add({ severity: 'success', summary: 'Avisos guardados' });
      },
      // El aviso del error lo da el interceptor (por ejemplo, un celular que no parece válido).
      error: () => this.saving.set(false),
    });
  }

  protected test(): void {
    this.testing.set(true);
    this.api.testAlerts().subscribe({
      next: (r) => {
        this.testing.set(false);
        const sent = r.channels.length ? `Enviado por ${r.channels.join(' y ')}.` : '';
        this.toast.add({ severity: r.problems.length ? 'warn' : 'success', summary: 'Aviso de prueba',
          detail: [sent, ...r.problems].filter(Boolean).join(' '), life: 8000 });
      },
      error: () => this.testing.set(false),
    });
  }

  private fill(v: WaAlertsView): void {
    this.events.set(v.prefs.events);
    this.email.set(v.prefs.email);
    this.whatsapp.set(v.prefs.whatsapp);
    this.phone.set(waLocalPhone(v.prefs.whatsappPhone));
    this.quietFrom.set(v.prefs.quietFrom);
    this.quietTo.set(v.prefs.quietTo ?? 7);
  }
}
