package com.poshibrido.catalog.application;

import com.poshibrido.shared.error.BusinessRuleException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Lista de precios para imprimir (decisión 383): el libro de precios que queda en el mostrador para seguir vendiendo
 * cuando se va la luz, a veces por días. Productos activos por categoría, con su código, el precio de la unidad base y
 * el de cada presentación (caja, paca), y opcionalmente el de otra lista (mayorista). Sin costos: la ve quien vende.
 * Con {@code branchId} solo lo que vende esa sede (decisión 378).
 */
@Service
@RequiredArgsConstructor
public class PriceBookService {

    private final BranchSaleCategories branchSales;

    @PersistenceContext
    private EntityManager em;

    /** Presentación (caja, paca): su precio general y, si la tiene, el de la lista adicional. */
    public record Presentation(String unit, BigDecimal factor, BigDecimal price, BigDecimal listPrice) {
    }

    /** {@code category}: "Platos › Postres" en una subcategoría; nula si el producto no tiene categoría. */
    public record Row(String category, String sku, String name, String unit, String barcode, BigDecimal price,
                      BigDecimal listPrice, boolean openPrice, List<Presentation> presentations) {
    }

    /** {@code listName}: nombre de la lista adicional, o nulo si solo se imprime el precio general. */
    public record PriceBook(String listName, List<Row> rows) {
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public PriceBook priceBook(UUID priceListId, UUID branchId) {
        String listName = null;
        if (priceListId != null) {
            List<Object[]> list = em.createNativeQuery(
                            "SELECT name, active, is_default FROM price_lists WHERE id = ?1")
                    .setParameter(1, priceListId).getResultList();
            if (list.isEmpty()) {
                throw new BusinessRuleException("La lista de precios no existe.");
            }
            Object[] l = list.getFirst();
            if (!(Boolean) l[1] || (Boolean) l[2]) {
                throw new BusinessRuleException("Elige una lista de precios activa distinta de la General.");
            }
            listName = (String) l[0];
        }
        Optional<Set<UUID>> allowed = branchSales.allowed(branchId);

        List<Object[]> products = em.createNativeQuery("""
                SELECT p.id, CASE WHEN pc.name IS NULL THEN c.name ELSE pc.name || ' › ' || c.name END AS category,
                       p.sku, p.name, u.code, p.base_unit_id, p.sale_price, p.open_price, p.category_id,
                       (SELECT b.barcode FROM product_barcodes b
                        WHERE b.product_id = p.id AND (b.unit_id IS NULL OR b.unit_id = p.base_unit_id)
                        ORDER BY b.internal, b.barcode LIMIT 1) AS barcode
                FROM products p
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN categories c ON c.id = p.category_id
                LEFT JOIN categories pc ON pc.id = c.parent_id
                WHERE p.deleted_at IS NULL AND p.active
                ORDER BY (c.name IS NULL), lower(coalesce(pc.name || ' › ' || c.name, c.name)), lower(p.name), p.sku
                """).getResultList();

        Map<UUID, List<Object[]>> conversions = new HashMap<>();
        for (Object[] r : (List<Object[]>) em.createNativeQuery("""
                SELECT c.product_id, c.unit_id, u.code, c.factor, c.sale_price FROM product_unit_conversions c
                JOIN units u ON u.id = c.unit_id ORDER BY c.factor""").getResultList()) {
            conversions.computeIfAbsent((UUID) r[0], k -> new ArrayList<>()).add(r);
        }
        Map<String, BigDecimal> listPrices = new HashMap<>();
        if (priceListId != null) {
            for (Object[] r : (List<Object[]>) em.createNativeQuery(
                            "SELECT product_id, unit_id, price FROM price_list_items WHERE price_list_id = ?1")
                    .setParameter(1, priceListId).getResultList()) {
                listPrices.put(r[0] + ":" + r[1], (BigDecimal) r[2]);
            }
        }

        List<Row> rows = new ArrayList<>(products.size());
        for (Object[] p : products) {
            UUID categoryId = (UUID) p[8];
            if (allowed.isPresent() && (categoryId == null || !allowed.get().contains(categoryId))) {
                continue;
            }
            UUID id = (UUID) p[0];
            BigDecimal price = (BigDecimal) p[6];
            List<Presentation> presentations = new ArrayList<>();
            for (Object[] c : conversions.getOrDefault(id, List.of())) {
                BigDecimal factor = (BigDecimal) c[3];
                BigDecimal own = (BigDecimal) c[4];
                // Igual que Product.generalPrice: sin precio propio, el de la unidad base por el factor.
                BigDecimal general = own != null ? own : price.multiply(factor).setScale(2, RoundingMode.HALF_UP);
                presentations.add(new Presentation((String) c[2], factor.stripTrailingZeros(), general,
                        listPrices.get(id + ":" + c[1])));
            }
            rows.add(new Row((String) p[1], (String) p[2], (String) p[3], (String) p[4], (String) p[9], price,
                    listPrices.get(id + ":" + p[5]), (Boolean) p[7], presentations));
        }
        return new PriceBook(listName, rows);
    }
}
