package com.poshibrido.orders.domain;

import com.poshibrido.shared.id.Ids;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Ruta de entrega (tabla {@code delivery_routes}, decisión 401): pedidos que salen juntos con un repartidor. Abierta =
 * "en ruta"; se cierra cuando vuelve el repartidor y se marcó cada parada.
 */
@Getter
@Entity
@Table(name = "delivery_routes")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class DeliveryRoute {

    public enum Status { OPEN, CLOSED }

    @Id
    private UUID id;

    @Column(nullable = false, updatable = false)
    private String prefix;

    @Column(nullable = false, updatable = false)
    private long number;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status;

    @Column(name = "route_date", nullable = false)
    private LocalDate routeDate;

    @Column
    private String zone;

    @Column(name = "driver_name", nullable = false)
    private String driverName;

    @Column(name = "driver_phone")
    private String driverPhone;

    @Column
    private String notes;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "closed_by")
    private UUID closedBy;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Version
    @Column(nullable = false)
    private Long version;

    public static DeliveryRoute create(String prefix, long number, LocalDate date, String zone, String driverName,
                                       String driverPhone, String notes, UUID actor) {
        DeliveryRoute route = new DeliveryRoute();
        route.id = Ids.newId();
        route.prefix = prefix;
        route.number = number;
        route.status = Status.OPEN;
        route.routeDate = date;
        route.zone = zone;
        route.driverName = driverName;
        route.driverPhone = driverPhone;
        route.notes = notes;
        route.createdBy = actor;
        route.createdAt = Instant.now();
        route.updatedBy = actor;
        route.updatedAt = route.createdAt;
        return route;
    }

    public String documentNumber() {
        return prefix + "-" + number;
    }

    public boolean isOpen() {
        return status == Status.OPEN;
    }

    public void update(LocalDate date, String zone, String driverName, String driverPhone, String notes, UUID actor) {
        this.routeDate = date;
        this.zone = zone;
        this.driverName = driverName;
        this.driverPhone = driverPhone;
        this.notes = notes;
        touch(actor);
    }

    public void close(UUID actor) {
        this.status = Status.CLOSED;
        this.closedBy = actor;
        this.closedAt = Instant.now();
        touch(actor);
    }

    public void touch(UUID actor) {
        this.updatedBy = actor;
        this.updatedAt = Instant.now();
    }
}
