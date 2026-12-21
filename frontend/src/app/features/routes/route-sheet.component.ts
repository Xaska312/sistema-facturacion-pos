import { Component, computed, input } from '@angular/core';
import { DeliveryRoute } from '../../core/api/api.models';
import { formatCop } from '../../shared/money';
import { formatDay } from '../orders/order-text';
import { stopItems } from './route-text';

/**
 * Hoja de ruta en hoja carta para el repartidor (decisión 401): cada parada con cliente, dirección, teléfono, qué lleva
 * y cuánto cobra, con casillas para marcar a mano cómo le fue. Se imprime con {@code printReceipt('.route-sheet-root')}.
 */
@Component({
  selector: 'app-route-sheet',
  template: `
    @let r = route();
    <article class="doc">
      <header class="head">
        <div>
          <p class="business">{{ businessName() }}</p>
          <p>Repartidor: <strong>{{ r.driverName }}</strong>{{ r.driverPhone ? ' · ' + r.driverPhone : '' }}</p>
          @if (r.zone) {
            <p>Zona: {{ r.zone }}</p>
          }
        </div>
        <div class="title">
          <p class="kind">HOJA DE RUTA</p>
          <p class="number">{{ r.number }}</p>
          <p>{{ day(r.routeDate) }}</p>
        </div>
      </header>
      @if (r.notes) {
        <p class="notes">{{ r.notes }}</p>
      }
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th class="left">Cliente y dirección</th>
            <th class="left">Lleva</th>
            <th>Cobrar</th>
            <th class="left check">Entregó / pagó</th>
          </tr>
        </thead>
        <tbody>
          @for (s of pending(); track s.id) {
            <tr>
              <td>{{ s.position }}</td>
              <td class="left">
                <strong>{{ s.order.customerName }}</strong> <span class="sub">{{ s.order.number }}</span>
                @if (s.order.address) {
                  <span class="sub">{{ s.order.address }}</span>
                }
                @if (s.order.customerPhone) {
                  <span class="sub">Tel. {{ s.order.customerPhone }}</span>
                }
                @if (s.order.notes) {
                  <span class="sub">{{ s.order.notes }}</span>
                }
              </td>
              <td class="left">{{ items(s) }}</td>
              <td>{{ s.order.balanceDue > 0 ? cop(s.order.balanceDue) : 'Pago' }}</td>
              <td class="left check">☐ Todo ☐ Parte ☐ No<br />☐ Efectivo ☐ Transf. ☐ Fiado</td>
            </tr>
          }
        </tbody>
      </table>
      <div class="totals">
        <p class="row big"><span>Total a cobrar</span><span>{{ cop(r.totals.toCollect) }}</span></p>
        <p class="row"><span>Paradas</span><span>{{ pending().length }}</span></p>
      </div>
      <p class="foot">Firma del repartidor al salir: ____________________ &nbsp; Al volver: ____________________</p>
    </article>
  `,
  styles: `
    .doc { width: 100%; max-width: 196mm; box-sizing: border-box; padding: 10mm 8mm; margin: 0 auto;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 10pt; line-height: 1.3;
      color: #000; background: #fff; }
    p { margin: 0; overflow-wrap: anywhere; }
    .head { display: flex; justify-content: space-between; gap: 8mm; align-items: flex-start;
      border-bottom: 2px solid #000; padding-bottom: 3mm; margin-bottom: 3mm; }
    .business { font-size: 14pt; font-weight: 700; }
    .title { text-align: right; white-space: nowrap; }
    .kind { font-size: 9pt; letter-spacing: 0.15em; font-weight: 700; }
    .number { font-size: 18pt; font-weight: 800; font-family: ui-monospace, 'Courier New', monospace; }
    .notes { margin-bottom: 3mm; font-style: italic; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 2mm 1.5mm; text-align: right; vertical-align: top; border-bottom: 1px solid #999; }
    th { font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1.5px solid #000; }
    tr { break-inside: avoid; }
    .left { text-align: left; }
    .check { white-space: nowrap; font-size: 9pt; }
    .sub { display: block; font-size: 9pt; color: #333; }
    .totals { margin: 4mm 0 0 auto; width: 75mm; }
    .row { display: flex; justify-content: space-between; gap: 4mm; padding: 1mm 0; }
    .big { font-size: 13pt; font-weight: 800; border-bottom: 1px solid #999; }
    .foot { margin-top: 10mm; font-size: 9pt; }
  `,
})
export class RouteSheetComponent {
  readonly route = input.required<DeliveryRoute>();
  readonly businessName = input('');
  protected readonly pending = computed(() => this.route().stops.filter((s) => s.result === 'PENDING'));
  protected readonly cop = formatCop;
  protected readonly day = formatDay;
  protected readonly items = stopItems;
}
