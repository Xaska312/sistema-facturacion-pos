package com.poshibrido.sales;

import com.poshibrido.support.IntegrationTest;
import com.poshibrido.support.TestApi.Owned;
import com.poshibrido.support.TestApi.Session;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Categorías de Vender con "Todas las categorías" (por defecto) o en fila como antes (decisión 402). */
class CategoryPanelSettingIT extends IntegrationTest {

    private static final String BASE = """
            "allowNegativeStock":false,"pricesIncludeTax":true,"timezone":"America/Bogota","currency":"COP",
            "receiptFooter":"Gracias","maxDiscountPercent":0""";

    @Test
    void theOwnerCanGoBackToTheCategoryRow() throws Exception {
        Owned owner = api.newTenant("categorias");
        Session s = owner.tenant();
        api.getWith(s, "/api/v1/settings").andExpect(jsonPath("$.categoryPanel").value(true));
        api.getWith(s, "/api/v1/sales/config").andExpect(jsonPath("$.categoryPanel").value(true));

        api.putWith(s, "/api/v1/settings", "{" + BASE + ",\"categoryPanel\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryPanel").value(false));
        api.getWith(s, "/api/v1/sales/config").andExpect(jsonPath("$.categoryPanel").value(false));

        // Un cliente que no lo manda no lo cambia
        api.putWith(s, "/api/v1/settings", "{" + BASE + "}").andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryPanel").value(false));
    }
}
