package com.poshibrido.orders.application;

import com.poshibrido.access.application.MemberDirectory;
import com.poshibrido.audit.application.AuditLogger;
import com.poshibrido.orders.application.OrderService.DeliverInput;
import com.poshibrido.orders.application.OrderViews.DeliveryResult;
import com.poshibrido.orders.application.OrderViews.OrderView;
import com.poshibrido.orders.application.RouteViews.AvailableOrder;
import com.poshibrido.orders.application.RouteViews.MethodTotal;
import com.poshibrido.orders.application.RouteViews.RouteRow;
import com.poshibrido.orders.application.RouteViews.RouteView;
import com.poshibrido.orders.application.RouteViews.StopView;
import com.poshibrido.orders.application.RouteViews.Totals;
import com.poshibrido.orders.domain.CustomerOrder;
import com.poshibrido.orders.domain.DeliveryRoute;
import com.poshibrido.orders.domain.OrderStatus;
import com.poshibrido.orders.domain.RouteStop;
import com.poshibrido.orders.infrastructure.DeliveryRouteRepository;
import com.poshibrido.orders.infrastructure.OrderRepository;
import com.poshibrido.orders.infrastructure.RouteStopRepository;
import com.poshibrido.sales.infrastructure.DocumentSequences;
import com.poshibrido.shared.api.PageResponse;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.shared.error.ConflictException;
import com.poshibrido.shared.error.NotFoundException;
import com.poshibrido.shared.security.CurrentActor;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Rutas de entrega (decisión 401): agrupar pedidos abiertos con un repartidor, la hoja de ruta y el cierre cuando
 * vuelve. Entregar una parada es la entrega de siempre del pedido ({@link OrderService#deliver}): una venta con lo
 * entregado, en la caja abierta de quien la registra. Orden de bloqueos: ruta → pedido (la entrega toma el pedido sin
 * la ruta, así que no hay espera circular).
 */
@Service
public class RouteService {

    static final String SEQUENCE = "ROUTE";
    static final int MAX_STOPS = 80;
    private static final int MAX_PAGE = 100;

    private static final String CUSTOMER_NAME = """
            CASE WHEN p.person_type = 'LEGAL' THEN p.business_name
                 ELSE trim(p.first_names || ' ' || p.last_names) END""";

    private final DeliveryRouteRepository routes;
    private final RouteStopRepository stops;
    private final OrderRepository orders;
    private final OrderService orderService;
    private final OrderQueryService orderQueries;
    private final DocumentSequences sequences;
    private final MemberDirectory members;
    private final AuditLogger audit;
    private final TransactionTemplate tx;

    @PersistenceContext
    private EntityManager em;

    public RouteService(DeliveryRouteRepository routes, RouteStopRepository stops, OrderRepository orders,
                        OrderService orderService, OrderQueryService orderQueries, DocumentSequences sequences,
                        MemberDirectory members, AuditLogger audit, PlatformTransactionManager transactionManager) {
        this.routes = routes;
        this.stops = stops;
        this.orders = orders;
        this.orderService = orderService;
        this.orderQueries = orderQueries;
        this.sequences = sequences;
        this.members = members;
        this.audit = audit;
        this.tx = new TransactionTemplate(transactionManager);
    }

    public record RouteInput(LocalDate routeDate, String zone, String driverName, String driverPhone, String notes,
                             List<UUID> orderIds) {
    }

    public enum Filter { OPEN, CLOSED, ALL }

    // ------------------------------------------------------------------ consultas

    public PageResponse<RouteRow> list(Filter filter, int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE);
        Filter f = filter == null ? Filter.OPEN : filter;
        return tx.execute(status -> {
            String where = f == Filter.ALL ? "TRUE" : "r.status = '" + (f == Filter.OPEN ? "OPEN" : "CLOSED") + "'";
            long total = Rows.lng(em.createNativeQuery("SELECT count(*) FROM delivery_routes r WHERE " + where)
                    .getSingleResult());
            Query query = em.createNativeQuery("""
                    SELECT r.id, r.prefix || '-' || r.number, r.status, r.route_date, r.zone, r.driver_name,
                           count(s.id),
                           count(s.id) FILTER (WHERE s.result = 'DELIVERED'),
                           count(s.id) FILTER (WHERE s.result = 'PARTIAL'),
                           count(s.id) FILTER (WHERE s.result = 'NOT_DELIVERED'),
                           count(s.id) FILTER (WHERE s.result = 'PENDING'),
                           r.closed_at
                    FROM delivery_routes r LEFT JOIN route_stops s ON s.route_id = r.id
                    WHERE %s
                    GROUP BY r.id
                    ORDER BY CASE WHEN r.status = 'OPEN' THEN 0 ELSE 1 END, r.route_date DESC, r.number DESC
                    LIMIT :size OFFSET :offset
                    """.formatted(where));
            query.setParameter("size", safeSize);
            query.setParameter("offset", (long) safePage * safeSize);
            List<RouteRow> rows = new ArrayList<>();
            for (Object row : query.getResultList()) {
                Object[] r = (Object[]) row;
                rows.add(new RouteRow(Rows.uuid(r[0]), Rows.str(r[1]), DeliveryRoute.Status.valueOf(Rows.str(r[2])),
                        Rows.date(r[3]), Rows.str(r[4]), Rows.str(r[5]), Rows.lng(r[6]), Rows.lng(r[7]),
                        Rows.lng(r[8]), Rows.lng(r[9]), Rows.lng(r[10]), Rows.instant(r[11])));
            }
            int pages = (int) Math.ceil(total / (double) safeSize);
            return new PageResponse<>(rows, safePage, safeSize, total, pages);
        });
    }

    /** Pedidos abiertos con algo por entregar que no están en otra ruta abierta, los más urgentes primero. */
    public List<AvailableOrder> availableOrders(String search) {
        return tx.execute(status -> {
            boolean noSearch = search == null || search.isBlank();
            String term = noSearch ? "" : search.trim().toLowerCase(Locale.ROOT);
            Query query = em.createNativeQuery("""
                    SELECT o.id, o.prefix || '-' || o.number, %s, p.phone, o.address, o.due_date,
                           t.pending, t.pending - t.available, t.items
                    FROM orders o
                    JOIN parties p ON p.id = o.customer_id
                    CROSS JOIN LATERAL (SELECT
                        coalesce((SELECT sum(i.total) FROM order_items i
                                  WHERE i.order_id = o.id AND i.sale_id IS NULL), 0) AS pending,
                        coalesce((SELECT sum(x.amount) FROM order_payments x WHERE x.order_id = o.id), 0) AS available,
                        (SELECT count(*) FROM order_items i WHERE i.order_id = o.id AND i.sale_id IS NULL) AS items) t
                    WHERE o.status = 'OPEN' AND t.items > 0
                      AND NOT EXISTS (SELECT 1 FROM route_stops s JOIN delivery_routes r ON r.id = s.route_id
                                      WHERE s.order_id = o.id AND r.status = 'OPEN')
                      AND (:noSearch OR lower(%s) LIKE :pattern OR lower(coalesce(o.address, '')) LIKE :pattern
                           OR CAST(o.number AS text) = :numberText)
                    ORDER BY o.due_date, o.number
                    LIMIT 200
                    """.formatted(CUSTOMER_NAME, CUSTOMER_NAME));
            query.setParameter("noSearch", noSearch);
            query.setParameter("pattern", noSearch ? "" : "%" + escape(term) + "%");
            query.setParameter("numberText", term.replaceFirst("^ped-?", ""));
            LocalDate today = orderQueries.today();
            List<AvailableOrder> result = new ArrayList<>();
            for (Object row : query.getResultList()) {
                Object[] r = (Object[]) row;
                LocalDate due = Rows.date(r[5]);
                result.add(new AvailableOrder(Rows.uuid(r[0]), Rows.str(r[1]), Rows.str(r[2]), Rows.str(r[3]),
                        Rows.str(r[4]), due, due.isBefore(today), Rows.decimal(r[6]), Rows.decimal(r[7]),
                        Rows.lng(r[8])));
            }
            return result;
        });
    }

    public RouteView view(UUID routeId) {
        return tx.execute(status -> {
            DeliveryRoute route = routes.findById(routeId)
                    .orElseThrow(() -> new NotFoundException("Ruta no encontrada."));
            List<RouteStop> list = stops.findByRouteIdOrderByPositionAsc(routeId);
            Map<UUID, List<String>> salesByStop = new HashMap<>();
            if (!list.isEmpty()) {
                Query sales = em.createNativeQuery("""
                        SELECT x.stop_id, s.prefix || '-' || s.number
                        FROM route_stop_sales x JOIN sales s ON s.id = x.sale_id
                        WHERE x.stop_id IN (:ids) ORDER BY s.number
                        """);
                sales.setParameter("ids", list.stream().map(RouteStop::getId).toList());
                for (Object row : sales.getResultList()) {
                    Object[] r = (Object[]) row;
                    salesByStop.computeIfAbsent(Rows.uuid(r[0]), k -> new ArrayList<>()).add(Rows.str(r[1]));
                }
            }
            List<StopView> views = new ArrayList<>();
            long delivered = 0;
            long partial = 0;
            long notDelivered = 0;
            long pending = 0;
            BigDecimal toCollect = BigDecimal.ZERO;
            for (RouteStop stop : list) {
                OrderView order = orderQueries.view(stop.getOrderId());
                switch (stop.getResult()) {
                    case DELIVERED -> delivered++;
                    case PARTIAL -> partial++;
                    case NOT_DELIVERED -> notDelivered++;
                    case PENDING -> {
                        pending++;
                        toCollect = toCollect.add(order.balanceDue().max(BigDecimal.ZERO));
                    }
                }
                views.add(new StopView(stop.getId(), stop.getPosition(), stop.getResult(), stop.getNote(),
                        stop.getSettledAt(), salesByStop.getOrDefault(stop.getId(), List.of()), order));
            }
            Query money = em.createNativeQuery("""
                    SELECT sp.method_code, pm.name, sp.affects_cash, sum(sp.amount)
                    FROM route_stop_sales x
                    JOIN route_stops rs ON rs.id = x.stop_id
                    JOIN sales s ON s.id = x.sale_id
                    JOIN sale_payments sp ON sp.sale_id = s.id
                    JOIN payment_methods pm ON pm.id = sp.payment_method_id
                    WHERE rs.route_id = :route AND s.status <> 'VOIDED'
                    GROUP BY sp.method_code, pm.name, sp.affects_cash, pm.sort_order
                    ORDER BY pm.sort_order, sp.method_code
                    """);
            money.setParameter("route", routeId);
            List<MethodTotal> methods = new ArrayList<>();
            BigDecimal cash = BigDecimal.ZERO;
            BigDecimal deliveredValue = BigDecimal.ZERO;
            for (Object row : money.getResultList()) {
                Object[] r = (Object[]) row;
                boolean affectsCash = Boolean.TRUE.equals(r[2]);
                BigDecimal amount = Rows.decimal(r[3]);
                methods.add(new MethodTotal(Rows.str(r[0]), Rows.str(r[1]), affectsCash, amount));
                deliveredValue = deliveredValue.add(amount);
                if (affectsCash) {
                    cash = cash.add(amount);
                }
            }
            Set<UUID> people = new HashSet<>();
            people.add(route.getCreatedBy());
            if (route.getClosedBy() != null) {
                people.add(route.getClosedBy());
            }
            Map<UUID, String> names = members.displayNames(people);
            return new RouteView(route.getId(), route.documentNumber(), route.getStatus(), route.getRouteDate(),
                    route.getZone(), route.getDriverName(), route.getDriverPhone(), route.getNotes(),
                    names.get(route.getCreatedBy()), route.getCreatedAt(),
                    route.getClosedBy() == null ? null : names.get(route.getClosedBy()), route.getClosedAt(), views,
                    new Totals(list.size(), delivered, partial, notDelivered, pending, toCollect, deliveredValue, cash,
                            methods));
        });
    }

    // ------------------------------------------------------------------ armar la ruta

    public RouteView create(RouteInput in) {
        UUID actor = CurrentActor.requireUserId();
        UUID id = tx.execute(status -> {
            Header header = header(in);
            DocumentSequences.Next next = sequences.next(SEQUENCE);
            DeliveryRoute route = DeliveryRoute.create(next.prefix(), next.number(), header.date(), header.zone(),
                    header.driver(), header.phone(), header.notes(), actor);
            em.persist(route);
            em.flush();
            int added = addStops(route, in.orderIds(), 0);
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("number", route.documentNumber());
            after.put("driver", route.getDriverName());
            after.put("date", route.getRouteDate().toString());
            after.put("stops", added);
            audit.log("ROUTE_CREATED", "delivery_route", route.getId(), null, after);
            return route.getId();
        });
        return view(id);
    }

    /** Cambia los datos de la ruta (fecha, zona, repartidor, indicaciones); las paradas no cambian. */
    public RouteView update(UUID routeId, RouteInput in) {
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = lockOpen(routeId);
            Header header = header(in);
            route.update(header.date(), header.zone(), header.driver(), header.phone(), header.notes(), actor);
            audit.log("ROUTE_UPDATED", "delivery_route", routeId, null, Map.of("driver", route.getDriverName()));
        });
        return view(routeId);
    }

    public RouteView addOrders(UUID routeId, List<UUID> orderIds) {
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = lockOpen(routeId);
            if (orderIds == null || orderIds.isEmpty()) {
                throw new BusinessRuleException("Elige los pedidos que van en la ruta.");
            }
            int last = stops.findByRouteIdOrderByPositionAsc(routeId).stream().mapToInt(RouteStop::getPosition)
                    .max().orElse(0);
            int added = addStops(route, orderIds, last);
            route.touch(actor);
            audit.log("ROUTE_ORDERS_ADDED", "delivery_route", routeId, null, Map.of("stops", added));
        });
        return view(routeId);
    }

    /** Saca un pedido de la ruta (solo si su parada no se ha marcado); el pedido vuelve a "por despachar". */
    public RouteView removeOrder(UUID routeId, UUID orderId) {
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = lockOpen(routeId);
            RouteStop stop = requireStop(routeId, orderId);
            if (stop.isSettled() || hasSales(stop.getId())) {
                throw new ConflictException("Esa parada ya se marcó: no se puede sacar de la ruta.");
            }
            em.remove(stop);
            em.flush();
            renumber(routeId);
            route.touch(actor);
            audit.log("ROUTE_ORDER_REMOVED", "delivery_route", routeId, null, Map.of("orderId", orderId));
        });
        return view(routeId);
    }

    /** Nuevo orden de las paradas: {@code orderIds} son todos los pedidos de la ruta en el orden de entrega. */
    public RouteView reorder(UUID routeId, List<UUID> orderIds) {
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = lockOpen(routeId);
            List<RouteStop> current = stops.findByRouteIdOrderByPositionAsc(routeId);
            Set<UUID> given = orderIds == null ? Set.of() : new LinkedHashSet<>(orderIds);
            Set<UUID> existing = new HashSet<>();
            current.forEach(s -> existing.add(s.getOrderId()));
            if (orderIds == null || given.size() != orderIds.size() || !given.equals(existing)) {
                throw new BusinessRuleException("El nuevo orden debe tener todos los pedidos de la ruta, una vez.");
            }
            Map<UUID, RouteStop> byOrder = new HashMap<>();
            current.forEach(s -> byOrder.put(s.getOrderId(), s));
            int position = 0;
            for (UUID orderId : orderIds) {
                byOrder.get(orderId).moveTo(++position);
            }
            route.touch(actor);
        });
        return view(routeId);
    }

    // ------------------------------------------------------------------ cuando vuelve el repartidor

    /**
     * Entrega de una parada: la entrega de siempre del pedido (todo, unas líneas o menos cantidad de una línea), con el
     * pago que trajo el repartidor (efectivo, transferencia, fiado…). La venta queda en la caja abierta de quien la
     * registra. Con la misma {@code Idempotency-Key} devuelve la misma entrega.
     */
    public RouteView deliver(UUID routeId, UUID orderId, DeliverInput in, String idempotencyKey) {
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = routes.findById(routeId)
                    .orElseThrow(() -> new NotFoundException("Ruta no encontrada."));
            if (!route.isOpen()) {
                throw new ConflictException("La ruta " + route.documentNumber() + " ya está cerrada.");
            }
            RouteStop stop = requireStop(routeId, orderId);
            if (stop.getResult() == RouteStop.Result.NOT_DELIVERED) {
                throw new ConflictException("Esa parada está marcada como no entregada. Desmárcala primero.");
            }
        });
        DeliveryResult result = orderService.deliver(orderId, in, idempotencyKey);
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            routes.lock(routeId);
            RouteStop stop = requireStop(routeId, orderId);
            em.createNativeQuery("INSERT INTO route_stop_sales (stop_id, sale_id) VALUES (:stop, :sale) "
                            + "ON CONFLICT DO NOTHING")
                    .setParameter("stop", stop.getId())
                    .setParameter("sale", result.saleId())
                    .executeUpdate();
            RouteStop.Result outcome = result.order().status() == OrderStatus.DELIVERED
                    ? RouteStop.Result.DELIVERED : RouteStop.Result.PARTIAL;
            stop.settle(outcome, stop.getNote(), actor);
            audit.log("ROUTE_STOP_DELIVERED", "delivery_route", routeId, null,
                    Map.of("orderId", orderId, "saleId", result.saleId(), "result", outcome.name()));
        });
        return view(routeId);
    }

    /** El pedido no se entregó (el cliente no estaba, no lo recibió…): sigue pendiente y no sale del inventario. */
    public RouteView notDelivered(UUID routeId, UUID orderId, String reason) {
        UUID actor = CurrentActor.requireUserId();
        String note = clean(reason, 255);
        if (note == null) {
            throw new BusinessRuleException("Escribe por qué no se entregó.");
        }
        tx.executeWithoutResult(status -> {
            lockOpen(routeId);
            RouteStop stop = requireStop(routeId, orderId);
            if (hasSales(stop.getId())) {
                throw new ConflictException("Ya se registró una entrega de ese pedido en esta ruta. Lo que falta sigue "
                        + "pendiente en el pedido.");
            }
            stop.settle(RouteStop.Result.NOT_DELIVERED, note, actor);
            audit.log("ROUTE_STOP_NOT_DELIVERED", "delivery_route", routeId, null,
                    Map.of("orderId", orderId, "reason", note));
        });
        return view(routeId);
    }

    /** Deshace "no se entregó" (se marcó por error). */
    public RouteView unmark(UUID routeId, UUID orderId) {
        tx.executeWithoutResult(status -> {
            lockOpen(routeId);
            RouteStop stop = requireStop(routeId, orderId);
            if (stop.getResult() != RouteStop.Result.NOT_DELIVERED) {
                throw new ConflictException("Solo se puede desmarcar una parada marcada como no entregada.");
            }
            stop.reset();
            audit.log("ROUTE_STOP_UNMARKED", "delivery_route", routeId, null, Map.of("orderId", orderId));
        });
        return view(routeId);
    }

    /**
     * Cierra la ruta. Las paradas sin marcar quedan como entregadas si su pedido ya se entregó por otro lado, y si no,
     * como no entregadas. Lo que no se entregó sigue pendiente en su pedido, listo para otra ruta.
     */
    public RouteView close(UUID routeId) {
        UUID actor = CurrentActor.requireUserId();
        tx.executeWithoutResult(status -> {
            DeliveryRoute route = lockOpen(routeId);
            List<RouteStop> list = stops.findByRouteIdOrderByPositionAsc(routeId);
            int unmarked = 0;
            for (RouteStop stop : list) {
                if (stop.isSettled()) {
                    continue;
                }
                CustomerOrder order = orders.findById(stop.getOrderId())
                        .orElseThrow(() -> new NotFoundException("Pedido no encontrado."));
                if (order.getStatus() == OrderStatus.DELIVERED) {
                    stop.settle(RouteStop.Result.DELIVERED, "Se entregó desde el pedido", actor);
                } else {
                    stop.settle(RouteStop.Result.NOT_DELIVERED, order.getStatus() == OrderStatus.CANCELLED
                            ? "Pedido cancelado" : "Sin marcar al cerrar la ruta", actor);
                    unmarked++;
                }
            }
            route.close(actor);
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("stops", list.size());
            after.put("closedUnmarked", unmarked);
            audit.log("ROUTE_CLOSED", "delivery_route", routeId, null, after);
        });
        return view(routeId);
    }

    // ------------------------------------------------------------------ apoyo

    private record Header(LocalDate date, String zone, String driver, String phone, String notes) {
    }

    private Header header(RouteInput in) {
        if (in.routeDate() == null) {
            throw new BusinessRuleException("Elige la fecha de la ruta.");
        }
        String driver = clean(in.driverName(), 120);
        if (driver == null) {
            throw new BusinessRuleException("Escribe quién reparte.");
        }
        String phone = clean(in.driverPhone(), 20);
        if (phone != null && !phone.matches("^[0-9 +()-]{7,20}$")) {
            throw new BusinessRuleException("El celular del repartidor no es válido.");
        }
        return new Header(in.routeDate(), clean(in.zone(), 80), driver, phone, clean(in.notes(), 500));
    }

    private int addStops(DeliveryRoute route, List<UUID> orderIds, int lastPosition) {
        if (orderIds == null) {
            return 0;
        }
        Set<UUID> unique = new LinkedHashSet<>(orderIds);
        if (unique.size() != orderIds.size()) {
            throw new BusinessRuleException("Un pedido aparece dos veces.");
        }
        int position = lastPosition;
        if (position + unique.size() > MAX_STOPS) {
            throw new BusinessRuleException("Máximo " + MAX_STOPS + " pedidos por ruta.");
        }
        for (UUID orderId : unique) {
            CustomerOrder order = orders.lock(orderId).orElseThrow(() -> new NotFoundException("Pedido no encontrado."));
            em.refresh(order);
            if (order.getStatus() != OrderStatus.OPEN) {
                throw new ConflictException("El pedido " + order.documentNumber() + " ya no está abierto.");
            }
            stops.findOpenByOrder(orderId).ifPresent(s -> {
                String number = routes.findById(s.getRouteId()).map(DeliveryRoute::documentNumber).orElse("");
                throw new ConflictException("El pedido " + order.documentNumber() + " ya va en la ruta " + number + ".");
            });
            em.persist(RouteStop.of(route.getId(), orderId, ++position));
        }
        em.flush();
        return unique.size();
    }

    private void renumber(UUID routeId) {
        int position = 0;
        for (RouteStop stop : stops.findByRouteIdOrderByPositionAsc(routeId)) {
            stop.moveTo(++position);
        }
    }

    private boolean hasSales(UUID stopId) {
        return Rows.lng(em.createNativeQuery("SELECT count(*) FROM route_stop_sales WHERE stop_id = :id")
                .setParameter("id", stopId).getSingleResult()) > 0;
    }

    private DeliveryRoute lockOpen(UUID routeId) {
        DeliveryRoute route = routes.lock(routeId).orElseThrow(() -> new NotFoundException("Ruta no encontrada."));
        em.refresh(route);
        if (!route.isOpen()) {
            throw new ConflictException("La ruta " + route.documentNumber() + " ya está cerrada.");
        }
        return route;
    }

    private RouteStop requireStop(UUID routeId, UUID orderId) {
        return stops.findByRouteIdAndOrderId(routeId, orderId)
                .orElseThrow(() -> new NotFoundException("Ese pedido no está en la ruta."));
    }

    private static String clean(String value, int max) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    private static String escape(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
