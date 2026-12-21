package com.poshibrido.orders.application;

import com.poshibrido.orders.application.OrderViews.OrderView;
import com.poshibrido.orders.domain.DeliveryRoute;
import com.poshibrido.orders.domain.RouteStop;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Vistas de rutas de entrega (decisión 401). */
public final class RouteViews {

    private RouteViews() {
    }

    /** Una fila de la lista de rutas. {@code value}: lo que vale lo pendiente de sus pedidos al salir. */
    public record RouteRow(UUID id, String number, DeliveryRoute.Status status, LocalDate routeDate, String zone,
                           String driverName, long stops, long delivered, long partial, long notDelivered,
                           long pending, Instant closedAt) {
    }

    /** Una parada: el pedido como está ahora, cómo le fue y las ventas con que se entregó en esta ruta. */
    public record StopView(UUID id, int position, RouteStop.Result result, String note, Instant settledAt,
                           List<String> saleNumbers, OrderView order) {
    }

    /** Lo cobrado en las entregas de la ruta, por medio de pago. */
    public record MethodTotal(String code, String name, boolean affectsCash, BigDecimal amount) {
    }

    /**
     * {@code toCollect}: lo que falta por pagar de los pedidos aún sin marcar (lo que el repartidor debería traer si
     * entrega todo); {@code cash}: lo que entró en efectivo con las entregas (lo que entrega el repartidor).
     */
    public record Totals(long stops, long delivered, long partial, long notDelivered, long pending,
                         BigDecimal toCollect, BigDecimal deliveredValue, BigDecimal cash, List<MethodTotal> methods) {
    }

    public record RouteView(UUID id, String number, DeliveryRoute.Status status, LocalDate routeDate, String zone,
                            String driverName, String driverPhone, String notes, String createdByName,
                            Instant createdAt, String closedByName, Instant closedAt, List<StopView> stops,
                            Totals totals) {
    }

    /** Un pedido abierto que se puede subir a una ruta (no está en otra ruta abierta). */
    public record AvailableOrder(UUID id, String number, String customerName, String customerPhone, String address,
                                 LocalDate dueDate, boolean overdue, BigDecimal pendingTotal, BigDecimal balanceDue,
                                 long pendingItems) {
    }
}
