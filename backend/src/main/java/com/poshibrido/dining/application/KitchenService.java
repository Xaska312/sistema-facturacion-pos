package com.poshibrido.dining.application;

import com.poshibrido.access.application.MemberDirectory;
import com.poshibrido.audit.application.AuditLogger;
import com.poshibrido.dining.application.KitchenViews.Ref;
import com.poshibrido.dining.application.KitchenViews.StationView;
import com.poshibrido.dining.application.KitchenViews.TicketItem;
import com.poshibrido.dining.application.KitchenViews.TicketModifier;
import com.poshibrido.dining.application.KitchenViews.TicketSummary;
import com.poshibrido.dining.application.KitchenViews.TicketView;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.shared.error.ConflictException;
import com.poshibrido.shared.error.ForbiddenException;
import com.poshibrido.shared.error.NotFoundException;
import com.poshibrido.shared.id.Ids;
import com.poshibrido.shared.security.CurrentActor;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Cocina y comandas (Fase 12b-3, decisión 270).
 * <ul>
 *   <li>Estaciones (Cocina, Bar…): cada producto va a la estación que tenga asignada él mismo, si no a la de su
 *       categoría y si no a la principal ("Cocina", que siempre existe y no se desactiva).</li>
 *   <li>Enviar: lo pedido en una cuenta sale en una comanda por estación; la línea queda "en cocina" (y quitarla ya
 *       necesita {@code tables:void}).</li>
 *   <li>Imprimir: la primera impresión la reclama un solo equipo (dos impresoras configuradas para la misma estación no
 *       sacan la comanda dos veces); reimprimir queda en la auditoría.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class KitchenService {

    static final int MAX_STATIONS = 10;
    static final int MAX_ASSIGNED = 500;
    /** Una impresora que se prende no saca comandas de hace más de esto. */
    static final Duration AUTO_PRINT_WINDOW = Duration.ofHours(2);
    static final Duration RECENT_WINDOW = Duration.ofHours(12);
    static final int MAX_TICKETS = 80;
    static final int MAX_BOARD = 100;
    static final String VIEW_PERMISSION = "kitchen:view";
    static final String SEND_PERMISSION = "kitchen:send";

    private final DiningService dining;
    private final MemberDirectory members;
    private final AuditLogger audit;
    private final DiningNotifier notifier;

    @PersistenceContext
    private EntityManager em;

    public record StationInput(String name, boolean main, boolean active, Integer position, List<UUID> categoryIds,
                               List<UUID> productIds) {
    }

    // ------------------------------------------------------------------ estaciones

    @Transactional(readOnly = true)
    public List<StationView> stations() {
        Map<UUID, List<Ref>> categories = refs("""
                SELECT s.station_id, c.id, c.name FROM kitchen_station_categories s
                JOIN categories c ON c.id = s.category_id ORDER BY s.station_id, lower(c.name)""");
        Map<UUID, List<Ref>> products = refs("""
                SELECT s.station_id, p.id, p.name FROM kitchen_station_products s
                JOIN products p ON p.id = s.product_id ORDER BY s.station_id, lower(p.name)""");
        List<StationView> result = new ArrayList<>();
        for (Object[] r : dining.rows("""
                SELECT id, name, is_main, position, active FROM kitchen_stations
                ORDER BY is_main DESC, active DESC, position, lower(name)""", Map.of())) {
            UUID id = (UUID) r[0];
            result.add(new StationView(id, (String) r[1], (Boolean) r[2], ((Number) r[3]).intValue(), (Boolean) r[4],
                    categories.getOrDefault(id, List.of()), products.getOrDefault(id, List.of())));
        }
        return result;
    }

    @Transactional
    public StationView createStation(StationInput input) {
        String name = DiningService.clean(input.name(), 40, "la estación");
        long count = count("SELECT count(*) FROM kitchen_stations", Map.of());
        if (count >= MAX_STATIONS) {
            throw new BusinessRuleException("Máximo " + MAX_STATIONS + " estaciones.");
        }
        requireUniqueName(name, null);
        List<UUID> categoryIds = distinct(input.categoryIds());
        List<UUID> productIds = distinct(input.productIds());
        requireAssignments(categoryIds, productIds);
        UUID id = Ids.newId();
        Instant now = Instant.now();
        UUID actor = CurrentActor.requireUserId();
        if (input.main()) {
            em.createNativeQuery("UPDATE kitchen_stations SET is_main = FALSE, version = version + 1 WHERE is_main")
                    .executeUpdate();
        }
        em.createNativeQuery("""
                INSERT INTO kitchen_stations (id, name, is_main, position, active, created_at, created_by, updated_at,
                                              updated_by, version)
                VALUES (?1, ?2, ?3, ?4, TRUE, ?5, ?6, ?5, ?6, 0)""")
                .setParameter(1, id).setParameter(2, name).setParameter(3, input.main())
                .setParameter(4, input.position() == null ? (int) count : input.position())
                .setParameter(5, now).setParameter(6, actor).executeUpdate();
        writeAssignments(id, categoryIds, productIds);
        StationView after = station(id);
        audit.log("KITCHEN_STATION_CREATED", "kitchen_station", id, null, stationData(after));
        return after;
    }

    @Transactional
    public StationView updateStation(UUID id, StationInput input) {
        StationView before = station(id);
        String name = DiningService.clean(input.name(), 40, "la estación");
        requireUniqueName(name, id);
        if (before.main() && !input.main()) {
            throw new BusinessRuleException("Para cambiar la estación principal, marca otra como principal.");
        }
        boolean active = input.main() || input.active();
        List<UUID> categoryIds = distinct(input.categoryIds());
        List<UUID> productIds = distinct(input.productIds());
        requireAssignments(categoryIds, productIds);
        if (input.main() && !before.main()) {
            em.createNativeQuery("UPDATE kitchen_stations SET is_main = FALSE, version = version + 1 WHERE is_main")
                    .executeUpdate();
        }
        em.createNativeQuery("""
                UPDATE kitchen_stations SET name = ?2, is_main = ?3, active = ?4, position = ?5, updated_at = ?6,
                       updated_by = ?7, version = version + 1 WHERE id = ?1""")
                .setParameter(1, id).setParameter(2, name).setParameter(3, input.main()).setParameter(4, active)
                .setParameter(5, input.position() == null ? before.position() : input.position())
                .setParameter(6, Instant.now()).setParameter(7, CurrentActor.requireUserId()).executeUpdate();
        writeAssignments(id, categoryIds, productIds);
        StationView after = station(id);
        audit.log("KITCHEN_STATION_UPDATED", "kitchen_station", id, stationData(before), stationData(after));
        return after;
    }

    StationView station(UUID id) {
        return stations().stream().filter(s -> s.id().equals(id)).findFirst()
                .orElseThrow(() -> new NotFoundException("Estación no encontrada."));
    }

    // ------------------------------------------------------------------ enviar

    /**
     * Envía a cocina las líneas indicadas de la cuenta (ya bloqueada por quien llama): una comanda por estación, en
     * el orden de las estaciones. Devuelve las comandas creadas.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<TicketSummary> send(UUID tabId, String tabLabel, UUID branchId, List<UUID> itemIds) {
        if (itemIds.isEmpty()) {
            return List.of();
        }
        List<Object[]> items = dining.rows("""
                SELECT i.id, i.product_id, i.name, i.quantity FROM tab_items i
                WHERE i.tab_id = :t AND i.id IN (:ids) AND i.sent_at IS NULL AND i.voided_at IS NULL
                ORDER BY i.position""", Map.of("t", tabId, "ids", itemIds));
        Set<UUID> products = new LinkedHashSet<>();
        items.forEach(i -> products.add((UUID) i[1]));
        Map<UUID, UUID> stationOf = stationsFor(products);
        Map<UUID, String> names = new LinkedHashMap<>();
        for (Object[] s : dining.rows("""
                SELECT id, name FROM kitchen_stations WHERE active ORDER BY is_main DESC, position, lower(name)""",
                Map.of())) {
            names.put((UUID) s[0], (String) s[1]);
        }
        Map<UUID, List<Object[]>> byStation = new LinkedHashMap<>();
        names.keySet().forEach(s -> byStation.put(s, new ArrayList<>()));
        for (Object[] i : items) {
            byStation.get(stationOf.get((UUID) i[1])).add(i);
        }
        UUID actor = CurrentActor.requireUserId();
        Instant now = Instant.now();
        String label = tabLabel.length() > 80 ? tabLabel.substring(0, 80) : tabLabel;
        List<TicketSummary> created = new ArrayList<>();
        List<Map<String, Object>> auditTickets = new ArrayList<>();
        for (Map.Entry<UUID, List<Object[]>> e : byStation.entrySet()) {
            if (e.getValue().isEmpty()) {
                continue;
            }
            UUID ticketId = Ids.newId();
            em.createNativeQuery("""
                    INSERT INTO kitchen_tickets (id, branch_id, tab_id, station_id, station_name, tab_label, sent_by,
                                                 sent_at, status, print_count)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'NEW', 0)""")
                    .setParameter(1, ticketId).setParameter(2, branchId).setParameter(3, tabId)
                    .setParameter(4, e.getKey()).setParameter(5, names.get(e.getKey())).setParameter(6, label)
                    .setParameter(7, actor).setParameter(8, now).executeUpdate();
            List<UUID> ids = e.getValue().stream().map(i -> (UUID) i[0]).toList();
            em.createNativeQuery("UPDATE tab_items SET sent_at = :at, ticket_id = :k WHERE id IN (:ids)")
                    .setParameter("ids", ids).setParameter("at", now).setParameter("k", ticketId).executeUpdate();
            long number = ((Number) em.createNativeQuery("SELECT number FROM kitchen_tickets WHERE id = ?1")
                    .setParameter(1, ticketId).getSingleResult()).longValue();
            created.add(new TicketSummary(ticketId, number, names.get(e.getKey()), now, 0, ids.size(), "NEW"));
            notifier.ticketSent(branchId, tabId, ticketId, number, e.getKey(), label);
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("number", number);
            t.put("station", names.get(e.getKey()));
            t.put("items", e.getValue().stream().map(i -> ((BigDecimal) i[3]).stripTrailingZeros().toPlainString()
                    + " × " + i[2]).toList());
            auditTickets.add(t);
        }
        if (!created.isEmpty()) {
            audit.log("KITCHEN_SENT", "tab", tabId, null, Map.of("label", label, "tickets", auditTickets));
        }
        return created;
    }

    /** Estación de cada producto: la suya, si no la de su categoría, si no la principal (solo estaciones activas). */
    Map<UUID, UUID> stationsFor(Collection<UUID> productIds) {
        UUID main = mainStation();
        Map<UUID, UUID> result = new LinkedHashMap<>();
        if (productIds.isEmpty()) {
            return result;
        }
        for (Object[] r : dining.rows("""
                SELECT p.id, coalesce(sp.id, sc.id)
                FROM products p
                LEFT JOIN kitchen_station_products ksp ON ksp.product_id = p.id
                LEFT JOIN kitchen_stations sp ON sp.id = ksp.station_id AND sp.active
                LEFT JOIN kitchen_station_categories ksc ON ksc.category_id = p.category_id
                LEFT JOIN kitchen_stations sc ON sc.id = ksc.station_id AND sc.active
                WHERE p.id IN (:ids)""", Map.of("ids", List.copyOf(productIds)))) {
            result.put((UUID) r[0], r[1] == null ? main : (UUID) r[1]);
        }
        productIds.forEach(p -> result.putIfAbsent(p, main));
        return result;
    }

    private UUID mainStation() {
        List<Object[]> found = dining.rows("SELECT id, name FROM kitchen_stations WHERE is_main", Map.of());
        if (found.isEmpty()) {
            throw new ConflictException("No hay estación principal de cocina.");
        }
        return (UUID) found.getFirst()[0];
    }

    // ------------------------------------------------------------------ comandas

    /** Comandas de la cuenta (por sus líneas: tras unir cuentas aparecen también las de la otra). */
    List<TicketSummary> ticketsOfTab(UUID tabId) {
        List<TicketSummary> result = new ArrayList<>();
        for (Object[] r : dining.rows("""
                SELECT k.id, k.number, k.station_name, k.sent_at, k.print_count, count(i.id), k.status
                FROM kitchen_tickets k JOIN tab_items i ON i.ticket_id = k.id
                WHERE i.tab_id = :t
                GROUP BY k.id ORDER BY k.number""", Map.of("t", tabId))) {
            result.add(new TicketSummary((UUID) r[0], ((Number) r[1]).longValue(), (String) r[2], Rows.instant(r[3]),
                    ((Number) r[4]).intValue(), ((Number) r[5]).intValue(), (String) r[6]));
        }
        return result;
    }

    /**
     * Comandas recientes de la sucursal (las últimas 12 horas, la más nueva primero). Con {@code pending}: las que
     * nadie ha impreso de las últimas 2 horas, la más vieja primero (para la impresora automática).
     */
    @Transactional(readOnly = true)
    public List<TicketView> tickets(UUID requestedBranch, List<UUID> stationIds, boolean pending) {
        UUID branchId = dining.resolveBranch(requestedBranch);
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("b", branchId);
        params.put("since", Instant.now().minus(pending ? AUTO_PRINT_WINDOW : RECENT_WINDOW));
        StringBuilder sql = new StringBuilder("SELECT id FROM kitchen_tickets WHERE branch_id = :b AND sent_at >= :since");
        if (stationIds != null && !stationIds.isEmpty()) {
            sql.append(" AND station_id IN (:s)");
            params.put("s", stationIds);
        }
        sql.append(pending ? " AND print_count = 0 ORDER BY number" : " ORDER BY number DESC");
        sql.append(" LIMIT ").append(MAX_TICKETS);
        var query = em.createNativeQuery(sql.toString());
        params.forEach(query::setParameter);
        List<UUID> ids = new ArrayList<>();
        for (Object id : query.getResultList()) {
            ids.add((UUID) id);
        }
        return views(ids);
    }

    @Transactional(readOnly = true)
    public TicketView ticket(UUID id) {
        List<TicketView> found = views(List.of(id));
        if (found.isEmpty()) {
            throw new NotFoundException("Comanda no encontrada.");
        }
        dining.requireBranch(found.getFirst().branchId());
        return found.getFirst();
    }

    /**
     * Registra una impresión. {@code auto}: la impresora automática reclama la primera (409 si otro equipo ya la
     * imprimió). A mano: siempre se puede; si ya se había impreso, queda en la auditoría como reimpresión.
     */
    @Transactional
    public TicketView print(UUID id, boolean auto) {
        List<Object[]> found = dining.rows("""
                SELECT branch_id, print_count, number, station_name, tab_label FROM kitchen_tickets
                WHERE id = :k FOR UPDATE""", Map.of("k", id));
        if (found.isEmpty()) {
            throw new NotFoundException("Comanda no encontrada.");
        }
        Object[] r = found.getFirst();
        dining.requireBranch((UUID) r[0]);
        int printed = ((Number) r[1]).intValue();
        if (auto && printed > 0) {
            throw new ConflictException("Esta comanda ya se imprimió.");
        }
        em.createNativeQuery("""
                UPDATE kitchen_tickets SET print_count = print_count + 1, printed_at = coalesce(printed_at, ?2)
                WHERE id = ?1""").setParameter(1, id).setParameter(2, Instant.now()).executeUpdate();
        if (printed > 0) {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("number", ((Number) r[2]).longValue());
            data.put("station", r[3]);
            data.put("label", r[4]);
            data.put("copy", printed + 1);
            audit.log("KITCHEN_TICKET_REPRINTED", "kitchen_ticket", id, null, data);
        }
        return ticket(id);
    }

    private List<TicketView> views(List<UUID> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        // Productos de cada comanda: los suyos (ORDER) o los anulados que avisa (VOID).
        List<Object[]> itemRows = dining.rows("""
                SELECT i.ticket_id, i.id, i.name, i.quantity, i.note, i.voided_at, i.position, i.prepared_at
                FROM tab_items i WHERE i.ticket_id IN (:ids)
                UNION ALL
                SELECT v.ticket_id, i.id, i.name, i.quantity, i.note, i.voided_at, i.position, i.prepared_at
                FROM kitchen_ticket_voids v JOIN tab_items i ON i.id = v.tab_item_id WHERE v.ticket_id IN (:ids)
                ORDER BY 7""", Map.of("ids", ids));
        Map<UUID, List<TicketModifier>> mods = new LinkedHashMap<>();
        List<UUID> itemIds = itemRows.stream().map(i -> (UUID) i[1]).distinct().toList();
        if (!itemIds.isEmpty()) {
            for (Object[] m : dining.rows("""
                    SELECT m.tab_item_id, m.group_name, m.option_name, m.quantity,
                           coalesce(g.min_select >= 1 AND g.max_select = 1, FALSE)
                    FROM tab_item_modifiers m
                    LEFT JOIN modifier_options o ON o.id = m.option_id
                    LEFT JOIN modifier_groups g ON g.id = o.group_id
                    WHERE m.tab_item_id IN (:items) ORDER BY m.tab_item_id, m.position""", Map.of("items", itemIds))) {
                mods.computeIfAbsent((UUID) m[0], k -> new ArrayList<>()).add(new TicketModifier((String) m[1],
                        (String) m[2], ((Number) m[3]).intValue(), (Boolean) m[4]));
            }
        }
        Map<UUID, List<TicketItem>> items = new LinkedHashMap<>();
        for (Object[] i : itemRows) {
            UUID itemId = (UUID) i[1];
            items.computeIfAbsent((UUID) i[0], k -> new ArrayList<>()).add(new TicketItem(itemId, (String) i[2],
                    ((BigDecimal) i[3]).setScale(4, RoundingMode.HALF_UP).stripTrailingZeros(), (String) i[4],
                    mods.getOrDefault(itemId, List.of()), i[5] != null, i[7] != null));
        }
        List<Object[]> data = dining.rows("""
                SELECT k.id, k.number, k.branch_id, k.tab_id, k.tab_label, t.kind, t.guests, t.notes, k.station_id,
                       k.station_name, k.sent_at, k.sent_by, k.status, k.print_count, k.kind, o.number,
                       k.preparing_at, k.ready_at, t.phone, t.address
                FROM kitchen_tickets k JOIN tabs t ON t.id = k.tab_id
                LEFT JOIN kitchen_tickets o ON o.id = k.void_of
                WHERE k.id IN (:ids)""", Map.of("ids", ids));
        Set<UUID> people = new HashSet<>();
        data.forEach(r -> people.add((UUID) r[11]));
        Map<UUID, String> names = members.displayNames(people);
        Map<UUID, TicketView> byId = new LinkedHashMap<>();
        for (Object[] r : data) {
            UUID id = (UUID) r[0];
            byId.put(id, new TicketView(id, ((Number) r[1]).longValue(), (UUID) r[2], (UUID) r[3], (String) r[4],
                    (String) r[5], Rows.integer(r[6]), (String) r[7], (String) r[18], (String) r[19], (UUID) r[8], (String) r[9], Rows.instant(r[10]),
                    (UUID) r[11], names.get((UUID) r[11]), (String) r[12], ((Number) r[13]).intValue(), (String) r[14],
                    r[15] == null ? null : ((Number) r[15]).longValue(), Rows.instant(r[16]), Rows.instant(r[17]),
                    items.getOrDefault(id, List.of())));
        }
        // Mismo orden en que se pidieron.
        return ids.stream().map(byId::get).filter(v -> v != null).toList();
    }

    // ------------------------------------------------------------------ pantalla de cocina (Fase 12b-4)

    /**
     * Lo que la cocina tiene por entregar en la sucursal (Nuevas, Preparando y Listas), la más vieja primero; con
     * {@code stationIds}, solo esas estaciones.
     */
    @Transactional(readOnly = true)
    public List<TicketView> board(UUID requestedBranch, List<UUID> stationIds) {
        UUID branchId = dining.resolveBranch(requestedBranch);
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("b", branchId);
        StringBuilder sql = new StringBuilder("""
                SELECT id FROM kitchen_tickets WHERE branch_id = :b AND kind = 'ORDER' AND status <> 'DELIVERED'""");
        if (stationIds != null && !stationIds.isEmpty()) {
            sql.append(" AND station_id IN (:s)");
            params.put("s", stationIds);
        }
        sql.append(" ORDER BY number LIMIT ").append(MAX_BOARD);
        var query = em.createNativeQuery(sql.toString());
        params.forEach(query::setParameter);
        List<UUID> ids = new ArrayList<>();
        for (Object id : query.getResultList()) {
            ids.add((UUID) id);
        }
        return views(ids);
    }

    /**
     * Cambia el estado de una comanda. La cocina ({@code kitchen:view}) la mueve entre Nueva, Preparando, Lista y
     * Entregada (también hacia atrás, por si se equivocó); quien atiende ({@code kitchen:send}) solo marca Entregada
     * lo que está Listo. Al quedar Lista se avisa a quien la envió.
     */
    @Transactional
    public TicketView setStatus(UUID id, String target) {
        List<Object[]> found = dining.rows("""
                SELECT branch_id, status, kind, number, station_id, tab_label, tab_id, sent_by FROM kitchen_tickets
                WHERE id = :k FOR UPDATE""", Map.of("k", id));
        if (found.isEmpty()) {
            throw new NotFoundException("Comanda no encontrada.");
        }
        Object[] r = found.getFirst();
        UUID branchId = (UUID) r[0];
        dining.requireBranch(branchId);
        if (!"ORDER".equals(r[2])) {
            throw new ConflictException("Un aviso de anulación no cambia de estado.");
        }
        String from = (String) r[1];
        if (from.equals(target)) {
            return ticket(id);
        }
        // El mesero marca entregado lo que llevó a la mesa, aunque la cocina no la haya marcado lista (en las cocinas
        // que solo imprimen la comanda nadie lo hace): así el mapa sabe que la mesa está comiendo (decisión 284).
        boolean waiterDelivers = "DELIVERED".equals(target) && CurrentActor.permissions().contains(SEND_PERMISSION);
        if (!waiterDelivers && !TicketStatus.allowed(from, target)) {
            throw new BusinessRuleException("No se puede pasar de " + TicketStatus.label(from) + " a "
                    + TicketStatus.label(target) + ".");
        }
        Set<String> permissions = CurrentActor.permissions();
        boolean kitchen = permissions.contains(VIEW_PERMISSION);
        boolean deliver = waiterDelivers;
        if (!kitchen && !deliver) {
            throw new ForbiddenException("Solo la cocina cambia el estado de la comanda; tú puedes marcarla entregada "
                    + "cuando esté lista.");
        }
        apply(id, r, from, target);
        return ticket(id);
    }

    /** Guarda el nuevo estado de la comanda ya bloqueada ({@code r}: su fila), lo deja en la auditoría y avisa. */
    private void apply(UUID id, Object[] r, String from, String target) {
        UUID branchId = (UUID) r[0];
        UUID actor = CurrentActor.requireUserId();
        Instant now = Instant.now();
        String set = switch (target) {
            case "NEW" -> "preparing_at = NULL, ready_at = NULL, ready_by = NULL";
            case "PREPARING" -> "preparing_at = coalesce(preparing_at, :now), ready_at = NULL, ready_by = NULL";
            case "READY" -> "ready_at = :now, ready_by = :actor, delivered_at = NULL, delivered_by = NULL";
            default -> "delivered_at = :now, delivered_by = :actor";
        };
        var update = em.createNativeQuery("UPDATE kitchen_tickets SET status = :st, " + set + " WHERE id = :k")
                .setParameter("st", target).setParameter("k", id);
        if (set.contains(":now")) {
            update.setParameter("now", now);
        }
        if (set.contains(":actor")) {
            update.setParameter("actor", actor);
        }
        update.executeUpdate();
        if ("NEW".equals(target)) {
            // De vuelta a Nueva: nada de lo marcado listo cuenta (decisión 400).
            em.createNativeQuery("UPDATE tab_items SET prepared_at = NULL, prepared_by = NULL WHERE ticket_id = ?1")
                    .setParameter(1, id).executeUpdate();
        }
        long number = ((Number) r[3]).longValue();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("number", number);
        data.put("label", r[5]);
        audit.log("KITCHEN_TICKET_STATUS", "kitchen_ticket", id, Map.of("status", from), withStatus(data, target));
        notifier.ticketStatus(branchId, (UUID) r[6], id, number, (UUID) r[4], (String) r[5], target,
                "READY".equals(target) ? (UUID) r[7] : actor);
    }

    /**
     * La cocina marca (o desmarca) un producto de la comanda como listo (decisión 400): la comida no sale toda a la
     * vez. El primero que se marca pasa la comanda de Nueva a Preparando; cuando están todos (sin contar los anulados)
     * queda Lista y se avisa a quien la envió; desmarcar uno de una Lista la devuelve a Preparando. Solo con
     * {@code kitchen:view} y mientras la comanda no se haya entregado.
     */
    @Transactional
    public TicketView setItemPrepared(UUID ticketId, UUID itemId, boolean prepared) {
        List<Object[]> found = dining.rows("""
                SELECT branch_id, status, kind, number, station_id, tab_label, tab_id, sent_by FROM kitchen_tickets
                WHERE id = :k FOR UPDATE""", Map.of("k", ticketId));
        if (found.isEmpty()) {
            throw new NotFoundException("Comanda no encontrada.");
        }
        Object[] r = found.getFirst();
        dining.requireBranch((UUID) r[0]);
        if (!CurrentActor.permissions().contains(VIEW_PERMISSION)) {
            throw new ForbiddenException("Solo la cocina marca los productos listos.");
        }
        if (!"ORDER".equals(r[2])) {
            throw new ConflictException("Un aviso de anulación no tiene productos por preparar.");
        }
        String from = (String) r[1];
        if ("DELIVERED".equals(from)) {
            throw new BusinessRuleException("Esta comanda ya se entregó.");
        }
        List<Object[]> item = dining.rows("""
                SELECT voided_at, prepared_at FROM tab_items WHERE id = :i AND ticket_id = :k FOR UPDATE""",
                Map.of("i", itemId, "k", ticketId));
        if (item.isEmpty()) {
            throw new NotFoundException("Ese producto no está en esta comanda.");
        }
        if (item.getFirst()[0] != null) {
            throw new BusinessRuleException("Ese producto se anuló: no lo prepares.");
        }
        if ((item.getFirst()[1] != null) != prepared) {
            var update = em.createNativeQuery(prepared
                    ? "UPDATE tab_items SET prepared_at = ?2, prepared_by = ?3 WHERE id = ?1"
                    : "UPDATE tab_items SET prepared_at = NULL, prepared_by = NULL WHERE id = ?1").setParameter(1, itemId);
            if (prepared) {
                update.setParameter(2, Instant.now()).setParameter(3, CurrentActor.requireUserId());
            }
            update.executeUpdate();
        }
        long left = count("""
                SELECT count(*) FROM tab_items WHERE ticket_id = :k AND voided_at IS NULL AND prepared_at IS NULL""",
                Map.of("k", ticketId));
        long done = count("""
                SELECT count(*) FROM tab_items WHERE ticket_id = :k AND voided_at IS NULL AND prepared_at IS NOT NULL""",
                Map.of("k", ticketId));
        String target = done == 0 ? ("NEW".equals(from) ? "NEW" : "PREPARING") : left == 0 ? "READY" : "PREPARING";
        if (!target.equals(from)) {
            apply(ticketId, r, from, target);
        } else {
            // Mismo estado: las otras pantallas y la cuenta del mesero se ponen al día igual.
            notifier.ticketStatus((UUID) r[0], (UUID) r[6], ticketId, ((Number) r[3]).longValue(), (UUID) r[4],
                    (String) r[5], from, CurrentActor.requireUserId());
        }
        return ticket(ticketId);
    }

    /**
     * Un producto que ya había salido a cocina se anuló (en la misma transacción): avisa en tiempo real y, para las
     * estaciones que imprimen, deja un aviso de anulación por imprimir.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void itemVoided(UUID itemId) {
        List<Object[]> found = dining.rows("""
                SELECT k.id, k.branch_id, k.tab_id, k.station_id, k.station_name, k.tab_label, k.number
                FROM tab_items i JOIN kitchen_tickets k ON k.id = i.ticket_id WHERE i.id = :i""", Map.of("i", itemId));
        if (found.isEmpty()) {
            return;
        }
        Object[] k = found.getFirst();
        UUID voidId = Ids.newId();
        em.createNativeQuery("""
                INSERT INTO kitchen_tickets (id, branch_id, tab_id, station_id, station_name, tab_label, sent_by, sent_at,
                                             status, print_count, kind, void_of)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'DELIVERED', 0, 'VOID', ?9)""")
                .setParameter(1, voidId).setParameter(2, k[1]).setParameter(3, k[2]).setParameter(4, k[3])
                .setParameter(5, k[4]).setParameter(6, k[5]).setParameter(7, CurrentActor.requireUserId())
                .setParameter(8, Instant.now()).setParameter(9, k[0]).executeUpdate();
        em.createNativeQuery("INSERT INTO kitchen_ticket_voids (ticket_id, tab_item_id) VALUES (?1, ?2)")
                .setParameter(1, voidId).setParameter(2, itemId).executeUpdate();
        notifier.itemVoided((UUID) k[1], (UUID) k[2], (UUID) k[0], ((Number) k[6]).longValue(), (UUID) k[3],
                (String) k[5]);
    }

    private static Map<String, Object> withStatus(Map<String, Object> data, String status) {
        Map<String, Object> copy = new LinkedHashMap<>(data);
        copy.put("status", status);
        return copy;
    }

    // ------------------------------------------------------------------ apoyo

    private void writeAssignments(UUID stationId, List<UUID> categoryIds, List<UUID> productIds) {
        em.createNativeQuery("DELETE FROM kitchen_station_categories WHERE station_id = ?1").setParameter(1, stationId)
                .executeUpdate();
        em.createNativeQuery("DELETE FROM kitchen_station_products WHERE station_id = ?1").setParameter(1, stationId)
                .executeUpdate();
        // Una categoría o un producto van a una sola estación: si estaban en otra, pasan a esta.
        for (UUID categoryId : categoryIds) {
            em.createNativeQuery("""
                    INSERT INTO kitchen_station_categories (category_id, station_id) VALUES (?1, ?2)
                    ON CONFLICT (category_id) DO UPDATE SET station_id = excluded.station_id""")
                    .setParameter(1, categoryId).setParameter(2, stationId).executeUpdate();
        }
        for (UUID productId : productIds) {
            em.createNativeQuery("""
                    INSERT INTO kitchen_station_products (product_id, station_id) VALUES (?1, ?2)
                    ON CONFLICT (product_id) DO UPDATE SET station_id = excluded.station_id""")
                    .setParameter(1, productId).setParameter(2, stationId).executeUpdate();
        }
    }

    private void requireAssignments(List<UUID> categoryIds, List<UUID> productIds) {
        if (categoryIds.size() + productIds.size() > MAX_ASSIGNED) {
            throw new BusinessRuleException("Máximo " + MAX_ASSIGNED + " productos y categorías por estación.");
        }
        requireExisting("categories", categoryIds, "Una de las categorías no existe.");
        requireExisting("products", productIds, "Uno de los productos no existe.");
    }

    private void requireExisting(String table, List<UUID> ids, String message) {
        if (ids.isEmpty()) {
            return;
        }
        if (count("SELECT count(*) FROM " + table + " WHERE id IN (:ids)", Map.of("ids", ids)) != ids.size()) {
            throw new NotFoundException(message);
        }
    }

    private void requireUniqueName(String name, UUID except) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("n", name);
        if (except != null) {
            params.put("x", except);
        }
        if (count("SELECT count(*) FROM kitchen_stations WHERE lower(name) = lower(:n)"
                + (except == null ? "" : " AND id <> :x"), params) > 0) {
            throw new ConflictException("Ya hay una estación llamada " + name + ".");
        }
    }

    private static List<UUID> distinct(List<UUID> ids) {
        return ids == null ? List.of() : List.copyOf(new LinkedHashSet<>(ids.stream().filter(i -> i != null).toList()));
    }

    private Map<UUID, List<Ref>> refs(String sql) {
        Map<UUID, List<Ref>> result = new LinkedHashMap<>();
        for (Object[] r : dining.rows(sql, Map.of())) {
            result.computeIfAbsent((UUID) r[0], k -> new ArrayList<>()).add(new Ref((UUID) r[1], (String) r[2]));
        }
        return result;
    }

    private static Map<String, Object> stationData(StationView s) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("name", s.name());
        data.put("main", s.main());
        data.put("active", s.active());
        data.put("categories", s.categories().stream().map(Ref::name).toList());
        data.put("products", s.products().stream().map(Ref::name).toList());
        return data;
    }

    private long count(String sql, Map<String, Object> params) {
        var query = em.createNativeQuery(sql);
        params.forEach(query::setParameter);
        return ((Number) query.getSingleResult()).longValue();
    }
}
