package com.poshibrido.dining.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Vistas de estaciones y comandas (Fase 12b-3, decisión 270). */
public final class KitchenViews {

    private KitchenViews() {
    }

    public record Ref(UUID id, String name) {
    }

    /** Estación (Cocina, Bar…) con los productos y categorías que tiene asignados. */
    public record StationView(UUID id, String name, boolean main, int position, boolean active,
                              List<Ref> categories, List<Ref> products) {
    }

    /**
     * Adición en la comanda. {@code highlight}: es la elección de un grupo obligatorio de una sola opción (el término
     * de la carne, el tamaño), que la cocina no puede pasar por alto.
     */
    public record TicketModifier(String groupName, String name, int quantity, boolean highlight) {
    }

    /** Producto de la comanda; {@code prepared}: la cocina ya lo marcó listo (decisión 400). */
    public record TicketItem(UUID id, String name, BigDecimal quantity, String note, List<TicketModifier> modifiers,
                             boolean voided, boolean prepared) {
    }

    /**
     * Comanda: lo que se envió de una cuenta a una estación de una vez. {@code tabLabel}: la cuenta como estaba al
     * enviar; {@code kind}, {@code guests} y {@code notes}: los de la cuenta ahora. {@code type} ORDER (lo enviado) o
     * VOID (aviso de anulación de productos de la comanda {@code voidOfNumber}, Fase 12b-4). {@code status}: NEW,
     * PREPARING, READY o DELIVERED.
     */
    public record TicketView(UUID id, long number, UUID branchId, UUID tabId, String tabLabel, String kind,
                             Integer guests, String notes, String phone, String address, UUID stationId, String stationName, Instant sentAt,
                             UUID sentById, String sentByName, String status, int printCount, String type,
                             Long voidOfNumber, Instant preparingAt, Instant readyAt, List<TicketItem> items) {
    }

    /** Comanda vista desde la cuenta. */
    public record TicketSummary(UUID id, long number, String stationName, Instant sentAt, int printCount, int items,
                                String status) {
    }
}
