package com.poshibrido.ai.application;

import com.poshibrido.cash.application.CashQueryService;
import com.poshibrido.cash.domain.CashSessionStatus;
import com.poshibrido.credit.application.CreditQueryService;
import com.poshibrido.finance.application.ExpenseService;
import com.poshibrido.finance.application.FinanceDashboardService;
import com.poshibrido.finance.application.IncomeStatementService;
import com.poshibrido.finance.application.WithholdingService;
import com.poshibrido.inventory.application.InventoryQueryService;
import com.poshibrido.inventory.application.LotQueryService;
import com.poshibrido.organization.application.BranchService;
import com.poshibrido.organization.application.BusinessSettingsApi;
import com.poshibrido.organization.domain.Branch;
import com.poshibrido.purchasing.application.PurchaseService;
import com.poshibrido.purchasing.application.PurchaseSuggestionService;
import com.poshibrido.reporting.application.ReportFilter;
import com.poshibrido.reporting.application.ReportQueryService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;

/**
 * Herramientas de "Pregúntale a tu negocio" (decisión 296): consultas de SOLO LECTURA sobre los mismos servicios de
 * los reportes. Cada una pide el permiso que pide su pantalla: a quien no lo tiene ni siquiera se le ofrece a la IA, y
 * si la IA la pide igual, se niega. Los resultados se recortan (pocas filas, máximo {@link #MAX_RESULT} caracteres).
 */
@Component
@RequiredArgsConstructor
public class AskTools {

    static final int MAX_RESULT = 8000;

    private final ReportQueryService reports;
    private final InventoryQueryService inventory;
    private final LotQueryService lots;
    private final CreditQueryService credit;
    private final PurchaseService purchases;
    private final CashQueryService cash;
    private final BranchService branches;
    private final ExpenseService expenses;
    private final IncomeStatementService incomeStatement;
    private final FinanceDashboardService financeDashboard;
    private final WithholdingService withholdings;
    private final BusinessSettingsApi settings;
    private final AskaManual manual;
    private final PurchaseSuggestionService suggestions;

    @PersistenceContext
    private EntityManager em;

    /** Una herramienta: nombre, permiso que pide (nulo = cualquiera), etiqueta para la pantalla y esquema. */
    record Tool(String name, String permission, String label, String description, Map<String, Object> schema,
                BiFunction<AskTools, Map<String, Object>, Object> run) {
    }

    private static final Map<String, Object> DESDE = Map.of("type", "string",
            "description", "Fecha inicial AAAA-MM-DD (incluida). Sin ella, hoy.");
    private static final Map<String, Object> HASTA = Map.of("type", "string",
            "description", "Fecha final AAAA-MM-DD (incluida). Sin ella, igual a desde o hoy.");
    private static final Map<String, Object> SUCURSAL = Map.of("type", "string",
            "description", "Nombre o código de la sucursal. Sin ella, todas.");
    private static final Map<String, Object> DESDE_MES = Map.of("type", "string",
            "description", "Fecha inicial AAAA-MM-DD (incluida). Sin ella, el primer día del mes en curso.");
    private static final Map<String, Object> HASTA_MES = Map.of("type", "string",
            "description", "Fecha final AAAA-MM-DD (incluida). Sin ella, hoy.");

    static final List<Tool> TOOLS = List.of(
            new Tool("sucursales", null, "Sucursales", "Lista las sucursales activas del negocio.",
                    schema(Map.of()), (t, in) -> t.branchList()),
            // Decisión 357: cómo se hace algo en XASKA, del manual de uso.
            new Tool("ayuda_app", null, "Manual de XASKA",
                    "Busca en el manual de uso de XASKA POS cómo se hace algo en la app (anular una venta, cerrar la "
                            + "caja, crear un producto, cargar una compra, dar un fiado…): pasos, consejos, quién "
                            + "puede hacerlo y el enlace a la sección. Devuelve hasta 3 secciones: usa solo la que responde lo "
                            + "que preguntan.",
                    schema(Map.of("buscar", Map.of("type", "string",
                            "description", "Lo que la persona quiere hacer, en pocas palabras.")), "buscar"),
                    (t, in) -> t.manual.search(text(in.get("buscar")))),
            new Tool("resumen_ventas", "reports:read", "Resumen de ventas",
                    "Totales de ventas en un rango: cantidad de ventas, total, base, impuestos, descuentos, ticket "
                            + "promedio, costo, utilidad, margen y anuladas.",
                    schema(Map.of("desde", DESDE, "hasta", HASTA, "sucursal", SUCURSAL)),
                    (t, in) -> t.reports.summary(t.filter(in))),
            new Tool("ventas_agrupadas", "reports:read", "Ventas agrupadas",
                    "Ventas de un rango agrupadas por día, sucursal, vendedor, medio de pago, categoría, hora del "
                            + "día (a qué hora se vende más) o día de la semana (qué día se vende más, con el "
                            + "promedio por día).",
                    schema(Map.of("agrupar", Map.of("type", "string",
                                    "enum", List.of("dia", "sucursal", "vendedor", "medio_pago", "categoria", "hora",
                                            "dia_semana")),
                            "desde", DESDE, "hasta", HASTA, "sucursal", SUCURSAL), "agrupar"),
                    (t, in) -> t.grouped(in)),
            new Tool("producto", "reports:read", "Ficha del producto",
                    "Precio de venta, costo, ganancia por unidad y margen (sin IVA), existencia total y ventas de 7 "
                            + "y 30 días (unidades y precio promedio cobrado) de los productos cuyo nombre, SKU o "
                            + "categoría coincide con un texto. Úsala para preguntas de precios, promociones o si un "
                            + "producto deja ganancia.",
                    schema(Map.of("buscar", Map.of("type", "string",
                            "description", "Nombre, SKU o categoría del producto.")), "buscar"),
                    (t, in) -> t.product(in)),
            new Tool("productos_vendidos", "reports:read", "Productos más vendidos",
                    "Productos más vendidos en un rango, por valor o por cantidad, con costo y utilidad.",
                    schema(Map.of("desde", DESDE, "hasta", HASTA, "sucursal", SUCURSAL,
                            "ordenar", Map.of("type", "string", "enum", List.of("valor", "cantidad")),
                            "limite", Map.of("type", "integer", "description", "De 1 a 30; 10 si no se indica."))),
                    (t, in) -> t.reports.topProducts(t.filter(in), clamp(integer(in.get("limite"), 10), 1, 30),
                            "cantidad".equals(in.get("ordenar")))),
            new Tool("margen_productos", "reports:read", "Margen de los productos",
                    "Precio, costo y margen (sin IVA) de TODO el catálogo activo, no solo de lo vendido, ordenado del "
                            + "que menos deja al que más (o al revés), con cuántos venden por debajo del costo, cuántos "
                            + "dejan menos del 10 % y cuántos tienen el costo en cero. Con categoria, solo esa "
                            + "categoría y sus subcategorías (gaseosas, aseo, licores…).",
                    schema(Map.of("categoria", Map.of("type", "string", "description", "Nombre de la categoría."),
                            "orden", Map.of("type", "string", "enum", List.of("menor_margen", "mayor_margen")),
                            "limite", Map.of("type", "integer", "description", "De 1 a 40; 20 si no se indica."))),
                    (t, in) -> t.margins(in)),
            new Tool("mis_ventas_hoy", "sales:read", "Mis ventas de hoy",
                    "Las ventas de hoy de quien pregunta: cantidad, total, ticket promedio y medios de pago.",
                    schema(Map.of()), (t, in) -> t.reports.myDay(com.poshibrido.shared.security.CurrentActor.requireUserId())),
            new Tool("existencias", "inventory:read", "Existencias",
                    "Existencia, mínimo y costo promedio de los productos que coinciden con un texto (nombre, SKU o "
                            + "código de barras), por sucursal.",
                    schema(Map.of("buscar", Map.of("type", "string", "description", "Nombre, SKU o código."),
                            "sucursal", SUCURSAL), "buscar"),
                    (t, in) -> t.stock(in)),
            new Tool("bajo_minimo", "inventory:read", "Productos bajo el mínimo",
                    "Productos que están en su mínimo o por debajo (para pedir).",
                    schema(Map.of("sucursal", SUCURSAL)),
                    (t, in) -> first(t.inventory.alerts(t.branch(in)), 50)),
            new Tool("vencimientos", "inventory:read", "Vencimientos",
                    "Lotes vencidos o por vencer con su existencia y valor, los que vencen primero arriba.",
                    schema(Map.of("estado", Map.of("type", "string", "enum", List.of("vencidos", "por_vencer")),
                            "sucursal", SUCURSAL), "estado"),
                    (t, in) -> t.lots.lots(t.branch(in), "vencidos".equals(in.get("estado"))
                            ? LotQueryService.LotStatus.EXPIRED : LotQueryService.LotStatus.EXPIRING, null, 0, 50)),
            new Tool("sin_rotacion", "reports:read", "Productos sin rotación",
                    "Productos con existencia que no se venden hace N días, con el valor quieto.",
                    schema(Map.of("dias", Map.of("type", "integer", "description", "De 30 a 365; 90 si no se indica."),
                            "sucursal", SUCURSAL)),
                    (t, in) -> t.slowMovers(in)),
            new Tool("inventario_valorizado", "reports:read", "Inventario valorizado",
                    "Valor total del inventario a costo promedio y los productos que más valen.",
                    schema(Map.of("sucursal", SUCURSAL)), (t, in) -> t.valuation(in)),
            new Tool("fiados", "credit:read", "Fiados",
                    "Cuánto deben los clientes (total y por antigüedad) y quiénes deben más; con buscar, un cliente.",
                    schema(Map.of("buscar", Map.of("type", "string", "description", "Nombre o documento del cliente."))),
                    (t, in) -> t.credit(in)),
            new Tool("cuentas_por_pagar", "purchases:read", "Cuentas por pagar",
                    "Lo que se le debe a los proveedores: total, vencido, lo que vence en 7 días y las facturas.",
                    schema(Map.of()), (t, in) -> t.payables()),
            // Decisión 360: lo mismo que la pestaña "Qué comprar" (por lo que se vende, no solo por el mínimo).
            new Tool("que_comprar", "purchases:read", "Qué comprar",
                    "Qué pedirle a cada proveedor según lo que se vende al día (últimos 7 y 30 días), lo que hay y "
                            + "los días que debe alcanzar, con la cantidad sugerida y el valor aproximado. Úsala para "
                            + "\"qué debo pedir\" o \"qué se me va a acabar\": no depende de que haya mínimos.",
                    schema(Map.of("sucursal", SUCURSAL)), (t, in) -> t.toBuy(in)),
            new Tool("cajas", "cash:read", "Cajas",
                    "Turnos de caja abiertos o cerrados en un rango, con lo esperado, lo contado y la diferencia. En "
                            + "las cajas abiertas trae cuánto efectivo debería haber ahora y de dónde sale (base, "
                            + "ventas, abonos, gastos, retiros…), si el usuario puede verlo.",
                    schema(Map.of("estado", Map.of("type", "string", "enum", List.of("abiertas", "cerradas")),
                            "desde", DESDE, "hasta", HASTA, "sucursal", SUCURSAL)),
                    (t, in) -> t.cashSessions(in)),
            // Finanzas (decisión 325).
            new Tool("gastos", "expenses:read", "Gastos",
                    "Gastos registrados en un rango (sin los anulados): total, cuánto salió de la caja, por categoría, "
                            + "por medio de pago y los más grandes. Con buscar, solo los que coinciden en nota, "
                            + "proveedor o referencia.",
                    schema(Map.of("desde", DESDE_MES, "hasta", HASTA_MES, "sucursal", SUCURSAL,
                            "buscar", Map.of("type", "string", "description", "Texto a buscar en los gastos."))),
                    (t, in) -> t.expenseReport(in)),
            new Tool("estado_resultados", "finance:read", "Estado de resultados",
                    "Ganancia del negocio en un rango: ventas sin IVA, costo de lo vendido, utilidad bruta, gastos "
                            + "por categoría y utilidad operativa, comparado con el periodo anterior y el mismo "
                            + "periodo del año pasado. Avisa los gastos fijos sin pagar del periodo.",
                    schema(Map.of("desde", DESDE_MES, "hasta", HASTA_MES, "sucursal", SUCURSAL)),
                    (t, in) -> t.incomeStatement.report(date(in.get("desde")), date(in.get("hasta")), t.branch(in))),
            new Tool("tablero_finanzas", "finance:read", "Tablero de finanzas y punto de equilibrio",
                    "El mes en curso: ventas, utilidad, flujo de dinero (entradas y salidas por medio de pago), lo "
                            + "que deben los clientes (fiados y pedidos), lo que se debe a proveedores, gastos contra "
                            + "el mes pasado, gastos fijos por pagar y el punto de equilibrio (cuánto hay que vender "
                            + "al mes y al día para cubrir los gastos).",
                    schema(Map.of()), (t, in) -> t.financeBoard()),
            new Tool("retenciones", "finance:read", "Retenciones",
                    "Retenciones que los clientes le hicieron al negocio en un rango: total por tipo (retefuente, "
                            + "reteIVA, reteICA), por cliente y los certificados que faltan por recibir.",
                    schema(Map.of("desde", DESDE_MES, "hasta", HASTA_MES)),
                    (t, in) -> t.withholdings.summary(new WithholdingService.Filter(date(in.get("desde")),
                            date(in.get("hasta")), null, null, null, false))));

    /** Las herramientas que la persona puede usar, en el formato de la API. */
    public List<Map<String, Object>> definitions(Set<String> permissions) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (Tool tool : TOOLS) {
            if (allowed(tool, permissions)) {
                list.add(Map.of("name", tool.name(), "description", tool.description(), "input_schema", tool.schema()));
            }
        }
        return list;
    }

    /** Etiqueta para mostrar qué se consultó. */
    public static String label(String name) {
        return TOOLS.stream().filter(t -> t.name().equals(name)).map(Tool::label).findFirst().orElse(name);
    }

    /** Resultado de una herramienta como texto para la IA. {@code error}: el texto explica el problema. */
    public record Outcome(String content, boolean error) {
    }

    public Outcome run(String name, Map<String, Object> input, Set<String> permissions) {
        Tool tool = TOOLS.stream().filter(t -> t.name().equals(name)).findFirst().orElse(null);
        if (tool == null) {
            return new Outcome("No existe esa consulta.", true);
        }
        if (!allowed(tool, permissions)) {
            return new Outcome("Quien pregunta no tiene permiso para ver esto en XASKA. Díselo con amabilidad.", true);
        }
        try {
            String json = AnthropicMessages.JSON.writeValueAsString(tool.run().apply(this, input == null ? Map.of() : input));
            return new Outcome(json.length() > MAX_RESULT ? json.substring(0, MAX_RESULT) + "…(recortado)" : json, false);
        } catch (IllegalArgumentException ex) {
            return new Outcome(ex.getMessage(), true);
        } catch (RuntimeException ex) {
            String message = ex.getMessage() == null ? "No se pudo consultar." : ex.getMessage();
            return new Outcome("No se pudo consultar: " + message, true);
        }
    }

    static boolean allowed(Tool tool, Set<String> permissions) {
        return tool.permission() == null || permissions.contains(tool.permission());
    }

    // ------------------------------------------------------------------ consultas

    private List<Map<String, Object>> branchList() {
        return activeBranches().stream().map(b -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("codigo", b.getCode());
            m.put("nombre", b.getName());
            return m;
        }).toList();
    }

    private Object product(Map<String, Object> in) {
        String search = text(in.get("buscar"));
        if (search == null) {
            throw new IllegalArgumentException("Falta qué producto buscar.");
        }
        ZoneId zone = reports.zone();
        LocalDate today = LocalDate.now(zone);
        Instant d7 = today.minusDays(7).atStartOfDay(zone).toInstant();
        Instant d30 = today.minusDays(30).atStartOfDay(zone).toInstant();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT p.sku, p.name, u.code, p.sale_price, p.cost, tx.rate, c.name,
                       coalesce((SELECT sum(b.quantity) FROM stock_balances b
                                 WHERE b.product_id = p.id AND b.lot_id IS NULL), 0),
                       coalesce(x.q7, 0), coalesce(x.t7, 0), coalesce(x.q30, 0), coalesce(x.t30, 0)
                FROM products p
                JOIN units u ON u.id = p.base_unit_id
                JOIN taxes tx ON tx.id = p.tax_id
                LEFT JOIN categories c ON c.id = p.category_id
                LEFT JOIN LATERAL (
                    SELECT sum(si.base_quantity) FILTER (WHERE s.created_at >= ?3) AS q7,
                           sum(si.total) FILTER (WHERE s.created_at >= ?3) AS t7,
                           sum(si.base_quantity) AS q30, sum(si.total) AS t30
                    FROM sale_items si JOIN sales s ON s.id = si.sale_id
                    WHERE si.product_id = p.id AND s.status = 'COMPLETED' AND s.created_at >= ?2) x ON TRUE
                WHERE p.active AND p.deleted_at IS NULL AND (p.name ILIKE ?1 OR p.sku ILIKE ?1 OR c.name ILIKE ?1)
                ORDER BY p.name LIMIT 10""")
                .setParameter(1, "%" + search.replace("%", "").replace("_", "") + "%")
                .setParameter(2, Timestamp.from(d30)).setParameter(3, Timestamp.from(d7)).getResultList();
        if (rows.isEmpty()) {
            return "No hay productos activos con \"" + search + "\".";
        }
        boolean withTax = settings.current().pricesIncludeTax();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            BigDecimal price = decimal(r[3]);
            BigDecimal cost = decimal(r[4]);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sku", r[0]);
            m.put("producto", r[1]);
            m.put("categoria", r[6]);
            m.put("unidad", r[2]);
            m.put("precioVenta", price);
            m.put("costoSinIva", cost);
            m.putAll(margin(price, cost, decimal(r[5]), withTax));
            m.put("existenciaTotal", decimal(r[7]));
            m.put("vendido7dias", decimal(r[8]));
            m.put("cobrado7dias", decimal(r[9]));
            m.put("vendido30dias", decimal(r[10]));
            m.put("cobrado30dias", decimal(r[11]));
            BigDecimal q30 = decimal(r[10]);
            m.put("precioPromedioCobrado30dias", q30.signum() == 0 ? null
                    : decimal(r[11]).divide(q30, 0, RoundingMode.HALF_UP));
            out.add(m);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nota", MARGIN_NOTE + " Lo cobrado incluye descuentos e impuestos.");
        result.put("productos", out);
        return result;
    }

    static final String MARGIN_NOTE = "precioVenta es el de la ficha (con IVA si el negocio vende con IVA incluido). "
            + "El costo se guarda sin IVA, así que la ganancia y el margen comparan sin IVA con sin IVA: margen = "
            + "ganancia ÷ precio sin IVA; sobreCosto = ganancia ÷ costo. Con el costo en cero el margen no es real.";

    /** Ganancia y márgenes sin IVA (decisión 348): el costo ya está sin IVA; al precio se le quita si lo trae. */
    static Map<String, Object> margin(BigDecimal price, BigDecimal cost, BigDecimal taxRate, boolean priceWithTax) {
        BigDecimal net = priceWithTax && taxRate.signum() > 0
                ? price.multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(100).add(taxRate), 2, RoundingMode.HALF_UP)
                : price;
        BigDecimal gain = net.subtract(cost);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("precioSinIva", net);
        m.put("gananciaPorUnidad", gain);
        m.put("margenPorcentaje", net.signum() == 0 ? null
                : gain.multiply(BigDecimal.valueOf(100)).divide(net, 1, RoundingMode.HALF_UP));
        m.put("sobreCostoPorcentaje", cost.signum() == 0 ? null
                : gain.multiply(BigDecimal.valueOf(100)).divide(cost, 1, RoundingMode.HALF_UP));
        m.put("costoEnCero", cost.signum() == 0);
        return m;
    }

    private Object margins(Map<String, Object> in) {
        String category = text(in.get("categoria"));
        int limit = clamp(integer(in.get("limite"), 20), 1, 40);
        boolean highest = "mayor_margen".equals(in.get("orden"));
        String like = category == null ? null : "%" + category.replace("%", "").replace("_", "") + "%";
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT p.sku, p.name, coalesce(c.name, 'Sin categoría'), p.sale_price, p.cost, tx.rate
                FROM products p
                JOIN taxes tx ON tx.id = p.tax_id
                LEFT JOIN categories c ON c.id = p.category_id
                LEFT JOIN categories parent ON parent.id = c.parent_id
                WHERE p.active AND p.deleted_at IS NULL AND NOT p.open_price
                  AND (CAST(?1 AS text) IS NULL OR c.name ILIKE ?1 OR parent.name ILIKE ?1)""")
                .setParameter(1, like).getResultList();
        if (rows.isEmpty()) {
            return category == null ? "No hay productos activos con precio fijo."
                    : "No hay productos activos en una categoría que se llame como \"" + category + "\".";
        }
        boolean withTax = settings.current().pricesIncludeTax();
        List<Map<String, Object>> all = new ArrayList<>();
        int belowCost = 0;
        int under10 = 0;
        int zeroCost = 0;
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sku", r[0]);
            m.put("producto", r[1]);
            m.put("categoria", r[2]);
            m.put("precioVenta", decimal(r[3]));
            m.put("costoSinIva", decimal(r[4]));
            m.putAll(margin(decimal(r[3]), decimal(r[4]), decimal(r[5]), withTax));
            if ((Boolean) m.get("costoEnCero")) {
                zeroCost++;
                continue;
            }
            BigDecimal pct = (BigDecimal) m.get("margenPorcentaje");
            if (pct != null && pct.signum() < 0) {
                belowCost++;
            }
            if (pct != null && pct.compareTo(BigDecimal.TEN) < 0) {
                under10++;
            }
            all.add(m);
        }
        java.util.Comparator<Map<String, Object>> byMargin = java.util.Comparator.comparing(
                m -> m.get("margenPorcentaje") == null ? BigDecimal.ZERO : (BigDecimal) m.get("margenPorcentaje"));
        all.sort(highest ? byMargin.reversed() : byMargin);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nota", MARGIN_NOTE + " Los de costo en cero no van en la lista: solo se cuentan.");
        result.put("productosRevisados", rows.size());
        result.put("debajoDelCosto", belowCost);
        result.put("menosDel10Porciento", under10);
        result.put("conCostoEnCero", zeroCost);
        result.put("productos", all.subList(0, Math.min(limit, all.size())));
        return result;
    }

    private static BigDecimal decimal(Object o) {
        return o == null ? BigDecimal.ZERO : o instanceof BigDecimal b ? b : new BigDecimal(o.toString());
    }

    private Object grouped(Map<String, Object> in) {
        ReportFilter f = filter(in);
        return switch (String.valueOf(in.get("agrupar"))) {
            case "dia" -> reports.byDay(f);
            case "sucursal" -> reports.byBranch(f);
            case "vendedor" -> reports.bySeller(f);
            case "medio_pago" -> reports.byPaymentMethod(f);
            case "categoria" -> reports.byCategory(f);
            // Decisión 356: solo las horas con ventas, como "14:00".
            case "hora" -> reports.byHour(f).stream().filter(h -> h.salesCount() > 0).map(h -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("hora", "%02d:00".formatted(h.hour()));
                m.put("ventas", h.salesCount());
                m.put("total", h.total());
                return m;
            }).toList();
            case "dia_semana" -> reports.byWeekday(f);
            default -> throw new IllegalArgumentException(
                    "agrupar debe ser dia, sucursal, vendedor, medio_pago, categoria, hora o dia_semana.");
        };
    }

    private Object stock(Map<String, Object> in) {
        String search = text(in.get("buscar"));
        if (search == null) {
            throw new IllegalArgumentException("Falta qué producto buscar.");
        }
        UUID only = branch(in);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Branch b : activeBranches()) {
            if (only != null && !only.equals(b.getId())) {
                continue;
            }
            for (var r : inventory.stock(b.getId(), search, null, PageRequest.of(0, 15, Sort.by("name"))).getContent()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("sucursal", b.getName());
                m.put("sku", r.sku());
                m.put("producto", r.name());
                m.put("unidad", r.unitCode());
                m.put("existencia", r.quantity());
                m.put("minimo", r.minStock());
                m.put("estado", r.status());
                m.put("costoPromedio", r.averageCost());
                rows.add(m);
            }
        }
        if (rows.isEmpty()) {
            // Decisión 360: los que no manejan inventario (platos, servicios) no salen en existencias.
            @SuppressWarnings("unchecked")
            List<Object> untracked = em.createNativeQuery("""
                    SELECT p.name FROM products p
                    WHERE p.active AND p.deleted_at IS NULL AND NOT p.track_inventory
                      AND (p.name ILIKE ?1 OR p.sku ILIKE ?1) ORDER BY p.name LIMIT 10""")
                    .setParameter(1, "%" + search.replace("%", "").replace("_", "") + "%").getResultList();
            return untracked.isEmpty() ? "No hay productos con \"" + search + "\"."
                    : "Estos productos no manejan inventario (se venden sin contar existencias, como platos preparados "
                    + "o servicios), así que no tienen existencia: " + String.join(", ", untracked.stream()
                    .map(String::valueOf).toList()) + ".";
        }
        return first(rows, 40);
    }

    private Object slowMovers(Map<String, Object> in) {
        var slow = reports.slowMovers(branch(in), clamp(integer(in.get("dias"), 90), 30, 365));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dias", slow.days());
        m.put("productos", slow.productCount());
        m.put("valorQuieto", slow.totalValue());
        m.put("masValiosos", slow.rows().stream()
                .sorted((a, b) -> b.value().compareTo(a.value())).limit(25).toList());
        return m;
    }

    private Object valuation(Map<String, Object> in) {
        var v = reports.inventoryValuation(branch(in));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("valorTotal", v.totalValue());
        m.put("productos", v.productCount());
        m.put("masValiosos", v.rows().stream().sorted((a, b) -> b.value().compareTo(a.value())).limit(20).toList());
        return m;
    }

    private Object credit(Map<String, Object> in) {
        Map<String, Object> m = new LinkedHashMap<>();
        String search = text(in.get("buscar"));
        if (search == null) {
            m.put("resumen", credit.summary());
        }
        m.put("clientes", credit.accounts(search, CreditQueryService.Filter.DEBT, 0, 20).content());
        return m;
    }

    private Object financeBoard() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("nota", "Ventas, utilidad, flujo y gastos son del mes en curso. En breakEven, grossMargin y "
                + "averageDailySales salen de los ÚLTIMOS 30 DÍAS (no del mes): dilo así y no los mezcles con el margen "
                + "del mes.");
        m.put("tablero", financeDashboard.dashboard());
        return m;
    }

    private Object toBuy(Map<String, Object> in) {
        UUID branchId = branch(in);
        List<Branch> active = activeBranches();
        if (branchId == null) {
            if (active.isEmpty()) {
                return "No hay sucursales activas.";
            }
            branchId = active.getFirst().getId();
        }
        UUID chosen = branchId;
        String branchName = active.stream().filter(b -> b.getId().equals(chosen)).map(Branch::getName).findFirst()
                .orElse("");
        var result = suggestions.suggestions(branchId);
        List<Map<String, Object>> groups = new ArrayList<>();
        for (var g : result.groups()) {
            Map<String, Object> gm = new LinkedHashMap<>();
            gm.put("proveedor", g.supplierName() == null ? "Sin compras registradas" : g.supplierName());
            gm.put("diasQueDebeAlcanzar", g.coverageDays());
            gm.put("valorAproximado", g.estimatedTotal());
            gm.put("productos", g.lines().stream().limit(15).map(l -> {
                Map<String, Object> lm = new LinkedHashMap<>();
                lm.put("producto", l.name());
                lm.put("unidad", l.unitCode());
                lm.put("hay", l.stock());
                lm.put("vendeAlDia", l.dailyAverage());
                lm.put("pedir", l.suggested());
                lm.put("valorAproximado", l.estimatedTotal());
                return lm;
            }).toList());
            groups.add(gm);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sucursal", branchName);
        if (active.size() > 1 && in.get("sucursal") == null) {
            m.put("nota", "El negocio tiene varias sucursales: esto es de " + branchName + ".");
        }
        m.put("proveedores", groups.isEmpty() ? "No hay nada que pedir por ahora." : first(groups, 10));
        m.put("dondeHacerlo", "Aska → Qué comprar, donde se revisa y se envía el pedido por WhatsApp.");
        return m;
    }

    private Object payables() {
        var p = purchases.payables(null);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("totalDebido", p.totalDue());
        m.put("vencido", p.overdue());
        m.put("venceEn7Dias", p.dueSoon());
        m.put("facturas", first(p.receipts(), 25));
        return m;
    }

    private Object cashSessions(Map<String, Object> in) {
        CashSessionStatus status = "abiertas".equals(in.get("estado")) ? CashSessionStatus.OPEN
                : "cerradas".equals(in.get("estado")) ? CashSessionStatus.CLOSED : null;
        LocalDate from = date(in.get("desde"));
        LocalDate to = date(in.get("hasta"));
        var sessions = cash.search(null, branch(in), status, null, from, to == null ? from : to, 0, 20).getContent();
        // Decisión 356: en las abiertas, el efectivo que debería haber ahora (el mismo parcial X de la pantalla).
        List<Object> out = new ArrayList<>();
        for (var session : sessions) {
            if (session.status() != CashSessionStatus.OPEN) {
                out.add(session);
                continue;
            }
            var report = cash.report(session.id());
            var c = report.cash();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("turno", session);
            m.put("ventasDelTurno", report.salesTotal());
            if (report.auditView()) {
                m.put("efectivoEsperadoAhora", c.expected());
                Map<String, Object> d = new LinkedHashMap<>();
                d.put("base", c.opening());
                d.put("ventasEnEfectivo", c.sales());
                d.put("devolucionesPorAnulaciones", c.voidRefunds());
                d.put("ingresos", c.incomes());
                d.put("abonosDeFiados", c.creditPayments());
                d.put("abonosDePedidos", c.orderPayments());
                d.put("gastos", c.expenses());
                d.put("retiros", c.withdrawals());
                d.put("pagosAProveedores", c.supplierPayments());
                d.put("propinas", c.tips());
                d.put("propinasEntregadas", c.tipPayouts());
                m.put("desgloseEfectivo", d);
            } else {
                m.put("efectivoEsperadoAhora", null);
                m.put("nota", "Cierre ciego: este usuario no puede ver el efectivo esperado de la caja.");
            }
            out.add(m);
        }
        return out;
    }

    private Object expenseReport(Map<String, Object> in) {
        ExpenseService.Filter f = expenses.normalize(new ExpenseService.Filter(date(in.get("desde")),
                date(in.get("hasta")), null, branch(in), null, null, null, false, false, text(in.get("buscar"))));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("resumen", expenses.summary(f));
        m.put("masGrandes", expenses.list(f, 0, 100).content().stream()
                .sorted((a, b) -> b.amount().compareTo(a.amount())).limit(15).map(e -> {
                    Map<String, Object> r = new LinkedHashMap<>();
                    r.put("fecha", e.date());
                    r.put("categoria", e.categoryName() == null ? "Sin clasificar" : e.categoryName());
                    r.put("valor", e.amount());
                    r.put("medioPago", e.paymentMethodName());
                    r.put("salioDeCaja", e.fromCash());
                    r.put("proveedor", e.supplierName());
                    r.put("nota", e.note());
                    return r;
                }).toList());
        return m;
    }

    // ------------------------------------------------------------------ apoyo

    ReportFilter filter(Map<String, Object> in) {
        LocalDate from = date(in.get("desde"));
        LocalDate to = date(in.get("hasta"));
        if (to == null) {
            to = from;
        }
        return new ReportFilter(reports.period(from, to), branch(in), null);
    }

    private List<Branch> activeBranches() {
        return branches.list(PageRequest.of(0, 100, Sort.by("code"))).getContent().stream().filter(Branch::isActive).toList();
    }

    /** La sucursal por nombre o código (sin distinguir mayúsculas); nula = todas. */
    UUID branch(Map<String, Object> in) {
        String wanted = text(in.get("sucursal"));
        if (wanted == null) {
            return null;
        }
        String w = wanted.toLowerCase(Locale.ROOT);
        List<Branch> all = activeBranches();
        return all.stream().filter(b -> b.getCode().equalsIgnoreCase(wanted) || b.getName().equalsIgnoreCase(wanted))
                .findFirst()
                .or(() -> all.stream().filter(b -> b.getName().toLowerCase(Locale.ROOT).contains(w)).findFirst())
                .map(Branch::getId)
                .orElseThrow(() -> new IllegalArgumentException("No hay una sucursal \"" + wanted + "\". Las sucursales son: "
                        + String.join(", ", all.stream().map(Branch::getName).toList()) + "."));
    }

    static LocalDate date(Object value) {
        String s = text(value);
        if (s == null) {
            return null;
        }
        try {
            return LocalDate.parse(s);
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException("La fecha \"" + s + "\" no es AAAA-MM-DD.");
        }
    }

    private static String text(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value).trim();
    }

    private static int integer(Object value, int fallback) {
        if (value instanceof Number n) {
            return n.intValue();
        }
        try {
            return value == null ? fallback : Integer.parseInt(String.valueOf(value).trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static int clamp(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    private static <T> List<T> first(List<T> list, int n) {
        return list.size() <= n ? list : list.subList(0, n);
    }

    private static Map<String, Object> schema(Map<String, Object> properties, String... required) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("type", "object");
        s.put("properties", properties);
        if (required.length > 0) {
            s.put("required", List.of(required));
        }
        return s;
    }
}
