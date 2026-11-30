import { Component, computed, input } from '@angular/core';
import { formatDateTime } from '../../shared/format';
import { formatCop } from '../../shared/money';
import { PriceBookGroup, PriceBookRow, presentationLabel, rowCode } from './price-book';

/**
 * Hoja de la lista de precios (decisión 383), en carta y a dos columnas para que quepan muchos productos. Siempre
 * negro sobre blanco. Con {@code receipt-print-root} y {@code price-book-root} se imprime con
 * {@code printReceipt('.price-book-root')}.
 */
@Component({
  selector: 'app-price-book-document',
  template: `
    <article class="doc">
      <header class="head">
        <div>
          <p class="business">{{ businessName() }}</p>
          @if (branchName(); as b) {
            <p>{{ b }}</p>
          }
        </div>
        <div class="title">
          <p class="kind">LISTA DE PRECIOS</p>
          <p>Vigente al {{ when() }}</p>
          <p>{{ count() }} productos</p>
        </div>
      </header>
      <p class="legend">{{ legend() }}</p>
      <div class="cols">
        @for (group of groups(); track group.category) {
          <section class="group">
            <h2><span class="name">{{ group.category }}</span>
              @if (listName(); as l) {
                <span class="col">General</span><span class="col">{{ l }}</span>
              }
            </h2>
            @for (row of group.rows; track row.sku) {
              <div class="item">
                <div class="line">
                  <span class="name">{{ row.name }}@if (row.unit !== 'UND') { <small>({{ row.unit }})</small> }</span>
                  <span class="price">{{ price(row) }}</span>
                  @if (listName()) {
                    <span class="price list">{{ cop(row.listPrice) }}</span>
                  }
                </div>
                @if (showCodes()) {
                  <p class="code">{{ code(row) }}</p>
                }
                @for (p of row.presentations; track p.unit) {
                  <div class="line sub">
                    <span class="name">{{ label(p) }}</span>
                    <span class="price">{{ cop(p.price) }}</span>
                    @if (listName()) {
                      <span class="price list">{{ cop(p.listPrice) }}</span>
                    }
                  </div>
                }
              </div>
            }
          </section>
        }
      </div>
      <p class="foot">Lista para consultar si no hay luz o internet. Cuando cambies precios, imprime una nueva.</p>
    </article>
  `,
  styles: `
    .doc { width: 100%; max-width: 200mm; box-sizing: border-box; padding: 9mm 8mm; margin: 0 auto;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 9pt; line-height: 1.25;
      color: #000; background: #fff; }
    p { margin: 0; }
    .head { display: flex; justify-content: space-between; gap: 6mm; align-items: flex-end;
      border-bottom: 2px solid #000; padding-bottom: 2.5mm; }
    .business { font-size: 14pt; font-weight: 800; }
    .title { text-align: right; }
    .kind { font-size: 11pt; letter-spacing: 0.12em; font-weight: 800; }
    .legend { font-size: 8pt; margin: 2mm 0 3mm; color: #222; }
    .cols { column-count: 2; column-gap: 7mm; column-rule: 1px solid #bbb; }
    .group { break-inside: auto; margin-bottom: 3mm; }
    h2 { display: flex; gap: 2mm; align-items: baseline; font-size: 9.5pt; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.04em; margin: 0 0 1mm; padding: 0.8mm 1.5mm; background: #e5e5e5; break-after: avoid; }
    h2 .col { font-size: 6.5pt; letter-spacing: 0.02em; min-width: 17mm; text-align: right; overflow: hidden;
      text-overflow: ellipsis; white-space: nowrap; max-width: 17mm; }
    .item { break-inside: avoid; padding: 0.9mm 0; border-bottom: 1px dotted #999; }
    .line { display: flex; gap: 2mm; align-items: baseline; }
    .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .name small { font-size: 7.5pt; }
    .price { white-space: nowrap; font-weight: 800; text-align: right; min-width: 17mm; }
    .list { font-weight: 600; min-width: 17mm; }
    .sub { padding-left: 3mm; font-size: 8.3pt; }
    .sub .price { font-weight: 700; }
    .code { font-family: ui-monospace, 'Courier New', monospace; font-size: 7.3pt; color: #333; }
    .foot { margin-top: 4mm; font-size: 7.5pt; color: #333; text-align: center; }
  `,
})
export class PriceBookDocumentComponent {
  readonly groups = input.required<PriceBookGroup[]>();
  readonly listName = input<string | null>(null);
  readonly businessName = input('');
  readonly branchName = input<string | null>(null);
  readonly showCodes = input(true);
  /** Momento de la impresión: los precios valen "al" momento en que se imprimió. */
  readonly printedAt = input<Date>(new Date());

  protected readonly when = computed(() => formatDateTime(this.printedAt()));
  protected readonly legend = computed(() => {
    const list = this.listName();
    const parts = [list ? `Precio general y precio ${list}.` : 'Precio general.'];
    if (this.showCodes()) {
      parts.push('Debajo del nombre, el código de barras o el código interno.');
    }
    return parts.join(' ');
  });
  protected readonly count = computed(() => this.groups().reduce((n, g) => n + g.rows.length, 0));

  protected cop(value: number | null): string {
    return value === null ? '—' : formatCop(value);
  }

  protected price(row: PriceBookRow): string {
    return row.openPrice ? 'Precio libre' : formatCop(row.price);
  }

  protected code(row: PriceBookRow): string {
    return rowCode(row);
  }

  protected label = presentationLabel;
}
