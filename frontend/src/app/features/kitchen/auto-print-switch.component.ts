import { Component, computed, inject } from '@angular/core';
import { KitchenPrinterService } from './kitchen-printer';

/**
 * Interruptor "Imprimir comandas solas" de este equipo (decisión 403). Sale solo si el equipo imprime alguna estación.
 * Apagado no imprime nada ni abre la ventana de Windows; las comandas quedan "Sin imprimir" en Comandas. Al prenderlo
 * no salen de golpe las acumuladas.
 */
@Component({
  selector: 'app-auto-print-switch',
  template: `
    @if (printer.config()) {
      <label class="auto-print" [class.auto-print--off]="!on()">
        <input type="checkbox" role="switch" class="size-6 shrink-0" [checked]="on()" (change)="toggle()"
               aria-describedby="auto-print-help" />
        <span class="flex flex-col">
          <span class="font-bold">{{ on() ? 'Imprimir comandas solas: prendido' : 'Imprimir comandas solas: apagado' }}</span>
          <span id="auto-print-help" class="text-xs">
            {{ on() ? 'Cada comanda sale apenas llega.' : 'No sale nada solo. Imprímelas desde Comandas cuando quieras.' }}
          </span>
        </span>
      </label>
    }
  `,
  styles: `
    .auto-print { display: inline-flex; align-items: center; gap: .6rem; padding: .5rem .8rem; border-radius: 12px;
      min-height: 44px; cursor: pointer; background: var(--brand-soft); color: var(--brand-soft-text); }
    .auto-print--off { background: var(--warning-soft); color: var(--warning-soft-text); }
  `,
})
export class AutoPrintSwitchComponent {
  protected readonly printer = inject(KitchenPrinterService);
  protected readonly on = computed(() => this.printer.config()?.auto !== false);

  protected toggle(): void {
    this.printer.setAuto(!this.on());
  }
}
