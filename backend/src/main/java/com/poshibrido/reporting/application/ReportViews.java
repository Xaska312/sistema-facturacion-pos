package com.poshibrido.reporting.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Vistas de los reportes. Solo cuentan las ventas registradas (no anuladas); las anuladas se informan aparte en el
 * resumen. {@code subtotal} es la base sin impuestos ni descuentos; utilidad = base − costo (costo promedio guardado
 * en cada venta).
 */
public final class ReportViews {

    private ReportViews() {
    }

    /**
     * Resumen de ventas del periodo. Los pedidos no son ventas hasta que se entregan (decisión 375): aparte se cuentan
     * los pedidos tomados en el periodo (sin anulados) y lo que entró por anticipos, neto de devoluciones, para que el
     * mes muestre lo vendido aunque se entregue después. No se suman al total: al entregar se vuelven venta.
     *
     * <p>Decisión 398 (pedido de una clienta con marmolería): {@code paidTotal} cuenta los pedidos en el mes en que se
     * pagan. Es el total vendido sin lo que las entregas pagaron con anticipos ({@code appliedDepositsTotal}) y con los
     * anticipos recibidos en el periodo ({@code depositsTotal}): cada peso de un pedido cuenta una sola vez, el día que
     * entró. Lo que falta al entregar cuenta el día de la entrega, como cualquier venta.
     */
    public record Summary(LocalDate from, LocalDate to, long salesCount, BigDecimal grossTotal,
                          BigDecimal discountTotal, BigDecimal subtotal, BigDecimal taxTotal, BigDecimal total,
                          BigDecimal averageTicket, BigDecimal cost, BigDecimal profit, BigDecimal marginPercent,
                          long voidedCount, BigDecimal voidedTotal, long ordersCount, BigDecimal ordersTotal,
                          BigDecimal depositsTotal, BigDecimal appliedDepositsTotal, BigDecimal paidTotal) {
    }

    /** Fila agrupada (por día, sucursal o vendedor) con su utilidad. */
    public record SalesRow(String key, String label, long salesCount, BigDecimal subtotal, BigDecimal taxTotal,
                           BigDecimal total, BigDecimal averageTicket, BigDecimal cost, BigDecimal profit,
                           BigDecimal marginPercent) {
    }

    public record PaymentRow(UUID paymentMethodId, String code, String name, long count, BigDecimal amount) {
    }

    public record ProductRow(UUID productId, String sku, String name, String categoryName, String unitCode,
                             BigDecimal quantity, BigDecimal subtotal, BigDecimal total, BigDecimal cost,
                             BigDecimal profit, BigDecimal marginPercent) {
    }

    /**
     * Adición vendida (Fase 12b-1): veces que salió (opción × cantidad de la línea) y lo que sumó al precio, antes de
     * descuentos.
     */
    public record ModifierRow(String groupName, String optionName, BigDecimal units, BigDecimal amount) {
    }

    public record CategoryRow(UUID categoryId, String categoryName, BigDecimal subtotal, BigDecimal total,
                              BigDecimal cost, BigDecimal profit, BigDecimal marginPercent) {
    }

    public record TaxRow(String taxType, BigDecimal taxRate, long salesCount, BigDecimal taxableBase,
                         BigDecimal taxAmount) {
    }

    public record InventoryRow(UUID branchId, String branchName, UUID productId, String sku, String name,
                               String categoryName, String unitCode, BigDecimal quantity, BigDecimal averageCost,
                               BigDecimal value) {
    }

    public record InventoryValuation(List<InventoryRow> rows, BigDecimal totalValue, long productCount) {
    }

    /**
     * Producto con existencia que no se vende hace {@code days} días o más (decisión 254). {@code lastSaleAt} nulo =
     * nunca se ha vendido en esa sucursal.
     */
    public record SlowMoverRow(UUID branchId, String branchName, UUID productId, String sku, String name,
                               String categoryName, String unitCode, BigDecimal quantity, BigDecimal averageCost,
                               BigDecimal value, Instant lastSaleAt) {
    }

    public record SlowMovers(int days, List<SlowMoverRow> rows, BigDecimal totalValue, long productCount) {
    }

    public record SaleLine(String documentNumber, Instant createdAt, String status, String branchName,
                           String registerCode, String sellerName, String customerDocument, String customerName,
                           BigDecimal discountTotal, BigDecimal subtotal, BigDecimal taxTotal, BigDecimal total,
                           String paymentMethods) {
    }

    public record HourRow(int hour, long salesCount, BigDecimal total) {
    }

    public record DayRow(LocalDate date, long salesCount, BigDecimal total) {
    }

    /** Ventas por día de la semana (1 = lunes … 7 = domingo) y cuántos de esos días tuvo el periodo con ventas. */
    public record WeekdayRow(int weekday, String name, int daysWithSales, long salesCount, BigDecimal total,
                             BigDecimal averagePerDay) {
    }

    /** Tablero del día (permiso reports:read). */
    public record Dashboard(LocalDate date, Summary today, BigDecimal yesterdayTotal, List<HourRow> byHour,
                            List<DayRow> last7Days, List<ProductRow> topProducts, List<PaymentRow> byPaymentMethod) {
    }

    /** Ventas propias del día (cajero o vendedor). */
    public record MyDay(LocalDate date, long salesCount, BigDecimal total, BigDecimal averageTicket,
                        List<PaymentRow> byPaymentMethod) {
    }
}
