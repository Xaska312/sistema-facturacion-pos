package com.poshibrido.orders.infrastructure;

import com.poshibrido.orders.domain.DeliveryRoute;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface DeliveryRouteRepository extends JpaRepository<DeliveryRoute, UUID> {

    /** Bloqueo de la ruta para cambiar sus paradas o cerrarla. Se toma antes que el pedido. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from DeliveryRoute r where r.id = :id")
    Optional<DeliveryRoute> lock(@Param("id") UUID id);
}
