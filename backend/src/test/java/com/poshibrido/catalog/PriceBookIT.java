package com.poshibrido.catalog;

import com.poshibrido.support.IntegrationTest;
import com.poshibrido.support.TestApi.Owned;
import com.poshibrido.support.TestApi.Session;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static com.poshibrido.catalog.CatalogFixtures.CJ;
import static com.poshibrido.catalog.CatalogFixtures.GENERAL;
import static com.poshibrido.catalog.CatalogFixtures.IVA19;
import static com.poshibrido.catalog.CatalogFixtures.PAQ;
import static com.poshibrido.catalog.CatalogFixtures.UND;
import static com.poshibrido.sales.PosTestSupport.id;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Decisión 383: la lista de precios para imprimir cuando se va la luz. Trae las presentaciones con su precio (el
 * propio o el de la unidad por el factor), el precio de la lista elegida, nada de costos, y no los inactivos.
 */
class PriceBookIT extends IntegrationTest {

    @Test
    void thePriceBookHasPresentationsAndTheChosenListButNoCosts() throws Exception {
        Owned owner = api.newTenant("libro");
        Session s = owner.tenant();
        UUID wholesale = id(api.postWith(s, "/api/v1/price-lists", """
                {"code":"mayorista","name":"Mayorista"}""").andExpect(status().isCreated()), "$.id");
        UUID drinks = id(api.postWith(s, "/api/v1/categories", "{\"name\":\"Bebidas\"}")
                .andExpect(status().isCreated()), "$.id");
        api.postWith(s, "/api/v1/products", """
                {"sku":"AGUA-600","name":"Agua 600 ml","categoryId":"%s","baseUnitId":"%s","taxId":"%s","cost":800,
                 "salePrice":1500,"trackInventory":false,
                 "conversions":[{"unitId":"%s","factor":24,"salePrice":30000},{"unitId":"%s","factor":6}],
                 "barcodes":[{"barcode":"7700000000017"}],
                 "listPrices":[{"priceListId":"%s","price":1300},{"priceListId":"%s","unitId":"%s","price":28000}]}
                """.formatted(drinks, UND, IVA19, CJ, PAQ, wholesale, wholesale, CJ)).andExpect(status().isCreated());
        UUID old = id(api.postWith(s, "/api/v1/products", """
                {"sku":"VIEJO","name":"Producto viejo","baseUnitId":"%s","taxId":"%s","salePrice":100,
                 "trackInventory":false}""".formatted(UND, IVA19)).andExpect(status().isCreated()), "$.id");
        api.postEmpty(s, "/api/v1/products/" + old + "/deactivate").andExpect(status().isOk());

        // Solo el precio general: sin lista, sin costos y sin el inactivo.
        api.getWith(s, "/api/v1/products/price-book").andExpect(status().isOk())
                .andExpect(jsonPath("$.listName").doesNotExist())
                .andExpect(jsonPath("$.rows[?(@.sku == 'AGUA-600')].category").value(hasItem("Bebidas")))
                .andExpect(jsonPath("$.rows[?(@.sku == 'AGUA-600')].barcode").value(hasItem("7700000000017")))
                .andExpect(jsonPath("$.rows[?(@.sku == 'AGUA-600')].price").value(hasItem(1500.0)))
                .andExpect(jsonPath("$.rows[*].sku").value(not(hasItem("VIEJO"))))
                .andExpect(jsonPath("$..cost").doesNotExist());

        // Con la lista Mayorista: su precio para la unidad y para la caja; el paquete no tiene y sale vacío.
        String withList = api.getWith(s, "/api/v1/products/price-book?priceListId=" + wholesale)
                .andExpect(status().isOk()).andExpect(jsonPath("$.listName").value("Mayorista"))
                .andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(withList)
                .contains("\"listPrice\":1300").contains("\"price\":30000").contains("\"listPrice\":28000")
                // PAQ sin precio propio: 6 × 1.500 = 9.000.
                .contains("\"price\":9000.00");

        // La lista General no se elige como adicional.
        api.getWith(s, "/api/v1/products/price-book?priceListId=" + GENERAL).andExpect(status().is(422))
                .andExpect(jsonPath("$.detail", containsString("distinta de la General")));

        // El cajero también la imprime (ve los precios en Vender).
        Session cashier = api.joinAs(s, owner.tenantId(), "CASHIER").session();
        api.getWith(cashier, "/api/v1/products/price-book").andExpect(status().isOk());
    }
}
