package com.poshibrido.orders.api;

import com.poshibrido.orders.api.OrderController.DeliverRequest;
import com.poshibrido.orders.application.RouteService;
import com.poshibrido.orders.application.RouteService.Filter;
import com.poshibrido.orders.application.RouteService.RouteInput;
import com.poshibrido.orders.application.RouteViews.AvailableOrder;
import com.poshibrido.orders.application.RouteViews.RouteRow;
import com.poshibrido.orders.application.RouteViews.RouteView;
import com.poshibrido.shared.api.PageResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Rutas de entrega (decisión 401). Usan los permisos de Pedidos y solo valen con el módulo Rutas encendido. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/routes")
public class RouteController {

    private static final String READ = "hasAuthority('module:routes') and hasAuthority('orders:read')";
    private static final String WRITE = "hasAuthority('module:routes') and hasAuthority('orders:create')";

    private final RouteService service;

    public record RouteRequest(@NotNull LocalDate routeDate, @Size(max = 80) String zone,
                               @NotBlank @Size(max = 120) String driverName, @Size(max = 20) String driverPhone,
                               @Size(max = 500) String notes, @Size(max = 80) List<@NotNull UUID> orderIds) {

        RouteInput toInput() {
            return new RouteInput(routeDate, zone, driverName, driverPhone, notes, orderIds);
        }
    }

    public record OrdersRequest(@NotEmpty @Size(max = 80) List<@NotNull UUID> orderIds) {
    }

    public record ReasonRequest(@NotBlank @Size(max = 255) String reason) {
    }

    /** {@code filter}: OPEN (en ruta, por defecto), CLOSED o ALL. */
    @GetMapping
    @PreAuthorize(READ)
    public PageResponse<RouteRow> list(@RequestParam(defaultValue = "OPEN") Filter filter,
                                       @RequestParam(defaultValue = "0") int page,
                                       @RequestParam(defaultValue = "20") int size) {
        return service.list(filter, page, size);
    }

    /** Pedidos abiertos que no van en otra ruta (para armar una). */
    @GetMapping("/available-orders")
    @PreAuthorize(READ)
    public List<AvailableOrder> availableOrders(@RequestParam(required = false) String search) {
        return service.availableOrders(search);
    }

    @GetMapping("/{id}")
    @PreAuthorize(READ)
    public RouteView get(@PathVariable UUID id) {
        return service.view(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(WRITE)
    public RouteView create(@Valid @RequestBody RouteRequest request) {
        return service.create(request.toInput());
    }

    @PutMapping("/{id}")
    @PreAuthorize(WRITE)
    public RouteView update(@PathVariable UUID id, @Valid @RequestBody RouteRequest request) {
        return service.update(id, request.toInput());
    }

    @PostMapping("/{id}/orders")
    @PreAuthorize(WRITE)
    public RouteView addOrders(@PathVariable UUID id, @Valid @RequestBody OrdersRequest request) {
        return service.addOrders(id, request.orderIds());
    }

    @PutMapping("/{id}/orders")
    @PreAuthorize(WRITE)
    public RouteView reorder(@PathVariable UUID id, @Valid @RequestBody OrdersRequest request) {
        return service.reorder(id, request.orderIds());
    }

    @DeleteMapping("/{id}/orders/{orderId}")
    @PreAuthorize(WRITE)
    public RouteView removeOrder(@PathVariable UUID id, @PathVariable UUID orderId) {
        return service.removeOrder(id, orderId);
    }

    /** Entrega de la parada como venta (en la caja abierta de quien la registra); requiere además vender. */
    @PostMapping("/{id}/orders/{orderId}/deliver")
    @PreAuthorize(WRITE + " and hasAuthority('sales:create')")
    public RouteView deliver(@PathVariable UUID id, @PathVariable UUID orderId,
                             @Valid @RequestBody DeliverRequest request,
                             @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey) {
        return service.deliver(id, orderId, request.toInput(), idempotencyKey);
    }

    @PostMapping("/{id}/orders/{orderId}/not-delivered")
    @PreAuthorize(WRITE)
    public RouteView notDelivered(@PathVariable UUID id, @PathVariable UUID orderId,
                                  @Valid @RequestBody ReasonRequest request) {
        return service.notDelivered(id, orderId, request.reason());
    }

    @PostMapping("/{id}/orders/{orderId}/unmark")
    @PreAuthorize(WRITE)
    public RouteView unmark(@PathVariable UUID id, @PathVariable UUID orderId) {
        return service.unmark(id, orderId);
    }

    @PostMapping("/{id}/close")
    @PreAuthorize(WRITE)
    public RouteView close(@PathVariable UUID id) {
        return service.close(id);
    }
}
