package com.poshibrido.orders.domain;

import com.poshibrido.shared.id.Ids;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

/** Parada de una ruta (tabla {@code route_stops}, decisión 401): un pedido, su orden en la ruta y cómo le fue. */
@Getter
@Entity
@Table(name = "route_stops")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RouteStop {

    /** Sin marcar, entregado todo, entregado una parte o no se entregó. */
    public enum Result { PENDING, DELIVERED, PARTIAL, NOT_DELIVERED }

    @Id
    private UUID id;

    @Column(name = "route_id", nullable = false, updatable = false)
    private UUID routeId;

    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;

    @Column(nullable = false)
    private int position;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Result result;

    @Column
    private String note;

    @Column(name = "settled_by")
    private UUID settledBy;

    @Column(name = "settled_at")
    private Instant settledAt;

    public static RouteStop of(UUID routeId, UUID orderId, int position) {
        RouteStop stop = new RouteStop();
        stop.id = Ids.newId();
        stop.routeId = routeId;
        stop.orderId = orderId;
        stop.position = position;
        stop.result = Result.PENDING;
        return stop;
    }

    public void moveTo(int position) {
        this.position = position;
    }

    public boolean isSettled() {
        return result != Result.PENDING;
    }

    public void settle(Result result, String note, UUID actor) {
        this.result = result;
        this.note = note;
        this.settledBy = actor;
        this.settledAt = Instant.now();
    }

    /** Vuelve a quedar sin marcar (se marcó "no se entregó" por error). */
    public void reset() {
        this.result = Result.PENDING;
        this.note = null;
        this.settledBy = null;
        this.settledAt = null;
    }
}
