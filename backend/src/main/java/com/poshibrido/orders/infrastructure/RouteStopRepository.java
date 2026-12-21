package com.poshibrido.orders.infrastructure;

import com.poshibrido.orders.domain.RouteStop;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RouteStopRepository extends JpaRepository<RouteStop, UUID> {

    List<RouteStop> findByRouteIdOrderByPositionAsc(UUID routeId);

    Optional<RouteStop> findByRouteIdAndOrderId(UUID routeId, UUID orderId);

    /** La parada del pedido en una ruta abierta, si está en una. */
    @Query("""
            select s from RouteStop s, DeliveryRoute r
            where r.id = s.routeId and s.orderId = :orderId
              and r.status = com.poshibrido.orders.domain.DeliveryRoute.Status.OPEN""")
    Optional<RouteStop> findOpenByOrder(@Param("orderId") UUID orderId);
}
