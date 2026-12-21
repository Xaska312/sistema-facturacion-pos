package com.poshibrido.catalog;

import com.jayway.jsonpath.JsonPath;
import com.poshibrido.support.IntegrationTest;
import com.poshibrido.support.TestApi.Joined;
import com.poshibrido.support.TestApi.Owned;
import com.poshibrido.support.TestApi.Session;
import org.junit.jupiter.api.Test;

import static com.poshibrido.sales.PosTestSupport.body;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Productos que se compran en paca o caja y se venden por unidad (decisión 403): la presentación se agrega desde
 * Recibir mercancía sin tocar lo demás del producto, y "Crear los que faltan" crea el producto por unidad con su paca.
 */
class InvoicePackagesIT extends IntegrationTest {

    static final String UND = "01920000-0000-7000-8000-000000000301";
    static final String CJ = "01920000-0000-7000-8000-000000000308";
    static final String PAQ = "01920000-0000-7000-8000-000000000309";

    @Test
    void addsThePackageFromTheReceiptAndCreatesMissingProductsByUnit() throws Exception {
        Owned owner = api.newTenant("pacas");
        Session s = owner.tenant();

        // Crear los que faltan: gaseosa en paca ×12, el producto queda por unidad y el código de la factura en la paca.
        String json = body(api.postWith(s, "/api/v1/products/from-invoice", """
                {"items":[{"lineNo":1,"sku":"GAS-400","name":"Gaseosa 400 ml","unitCode":"UND","taxCode":"IVA19",
                  "cost":2000,"price":3000,"barcode":"17702001001002","packageUnitCode":"PAQ","packageFactor":12}]}""")
                .andExpect(status().isOk()));
        String id = JsonPath.read(json, "$.lines[0].products[0].productId");
        api.getWith(s, "/api/v1/products/" + id).andExpect(status().isOk())
                .andExpect(jsonPath("$.baseUnitCode").value("UND"))
                .andExpect(jsonPath("$.cost").value(2000))
                .andExpect(jsonPath("$.conversions[0].unitCode").value("PAQ"))
                .andExpect(jsonPath("$.conversions[0].factor").value(12))
                .andExpect(jsonPath("$.barcodes[0].unitId").value(PAQ));

        // Desde la recepción: agregar caja ×24 sin tocar la paca ni el precio.
        api.postWith(s, "/api/v1/products/" + id + "/presentations", "{\"unitId\":\"" + CJ + "\",\"factor\":24}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conversions.length()").value(2))
                .andExpect(jsonPath("$.conversions[1].unitCode").value("CJ"))
                .andExpect(jsonPath("$.salePrice").value(3000));
        // La misma otra vez no cambia nada; la misma unidad con otro factor no se puede.
        api.postWith(s, "/api/v1/products/" + id + "/presentations", "{\"unitId\":\"" + CJ + "\",\"factor\":24}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.conversions.length()").value(2));
        api.postWith(s, "/api/v1/products/" + id + "/presentations", "{\"unitId\":\"" + CJ + "\",\"factor\":30}")
                .andExpect(status().is(422))
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("ya tiene la presentación CJ ×24")));
        api.postWith(s, "/api/v1/products/" + id + "/presentations", "{\"unitId\":\"" + UND + "\",\"factor\":6}")
                .andExpect(status().is(422));
        api.postWith(s, "/api/v1/products/" + id + "/presentations", "{\"unitId\":\"" + CJ + "\",\"factor\":1}")
                .andExpect(status().is(400));

        // Un cajero no crea presentaciones.
        Joined cashier = api.joinAs(s, owner.tenantId(), "CASHIER");
        api.postWith(cashier.session(), "/api/v1/products/" + id + "/presentations",
                "{\"unitId\":\"" + PAQ + "\",\"factor\":6}").andExpect(status().isForbidden());

        // El empaque y la unidad de venta no pueden ser la misma.
        api.postWith(s, "/api/v1/products/from-invoice", """
                {"items":[{"lineNo":1,"sku":"MAL-2","name":"Mal","unitCode":"UND","taxCode":"IVA19","cost":1,
                  "price":2,"packageUnitCode":"UND","packageFactor":6}]}""")
                .andExpect(status().isUnprocessableEntity());
        assertThat(id).isNotBlank();
    }
}
