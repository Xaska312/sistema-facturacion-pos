package com.poshibrido.orders;

import com.jayway.jsonpath.JsonPath;
import com.poshibrido.sales.PosTestSupport;
import com.poshibrido.support.IntegrationTest;
import com.poshibrido.support.TestApi;
import com.poshibrido.support.TestApi.Owned;
import com.poshibrido.support.TestApi.Session;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static com.poshibrido.sales.PosTestSupport.CAJA_1;
import static com.poshibrido.sales.PosTestSupport.CASH;
import static com.poshibrido.sales.PosTestSupport.TRANSFER;
import static com.poshibrido.sales.PosTestSupport.body;
import static com.poshibrido.sales.PosTestSupport.id;
import static com.poshibrido.sales.PosTestSupport.key;
import static com.poshibrido.sales.PosTestSupport.number;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Rutas de entrega de una distribuidora (decisión 401). */
class RoutesIT extends IntegrationTest {

    static final UUID CREDIT = UUID.fromString("01920000-0000-7000-8000-000000000704");

    private PosTestSupport pos;

    @BeforeEach
    void setUpPos() {
        pos = new PosTestSupport(api);
    }

    @Test
    void routeWithFullPartialAndFailedDeliveries() throws Exception {
        Owned owner = api.newTenant("distribuidora");
        Session off = owner.tenant();
        // Sin el módulo Rutas no hay rutas.
        api.getWith(off, "/api/v1/routes").andExpect(status().isForbidden());
        api.putWith(off, "/api/v1/business-profile", """
                {"businessType":"DISTRIBUTOR","modules":["CREDIT","ORDERS","QUOTES","ROUTES"]}
                """).andExpect(status().isOk());
        Session s = TestApi.session(api.refreshRaw(off.refreshToken()).andExpect(status().isOk()).andReturn());

        UUID rice = pos.productWithStock(s, "ARROZ", "10000", "100", "7000");
        UUID oil = pos.productWithStock(s, "ACEITE", "20000", "50", "15000");
        UUID donJose = customer(s, "7001", "José", "Rincón", 0);
        UUID laEsquina = customer(s, "7002", "Marta", "Esquina", 500000);
        UUID dona = customer(s, "7003", "Rosa", "Lugo", 0);
        String due = today().toString();

        UUID first = order(s, donJose, due, "Calle 5 # 3-10", rice, "10", null, null);
        UUID second = order(s, laEsquina, due, "Barrio Centro", rice, "10", oil, "5");
        UUID third = order(s, dona, due, null, oil, "2", null, null);

        String available = body(api.getWith(s, "/api/v1/routes/available-orders").andExpect(status().isOk()));
        assertThat(((List<?>) JsonPath.read(available, "$")).size()).isEqualTo(3);

        // Validaciones al armar la ruta
        api.postWith(s, "/api/v1/routes", """
                {"routeDate":"%s","driverName":" ","orderIds":[]}""".formatted(due)).andExpect(status().is(400));
        String created = body(api.postWith(s, "/api/v1/routes", """
                {"routeDate":"%s","zone":"Centro","driverName":"Carlos","driverPhone":"3105551234",
                 "orderIds":["%s","%s","%s"]}""".formatted(due, first, second, third)).andExpect(status().isCreated()));
        UUID route = UUID.fromString(JsonPath.read(created, "$.id"));
        assertThat((String) JsonPath.read(created, "$.number")).isEqualTo("RUT-1");
        assertThat(((List<?>) JsonPath.read(created, "$.stops")).size()).isEqualTo(3);
        assertThat(number(created, "$.totals.toCollect")).isEqualByComparingTo("340000");

        // Un pedido va en una sola ruta abierta, y ya no sale como disponible
        api.postWith(s, "/api/v1/routes", """
                {"routeDate":"%s","driverName":"Pedro","orderIds":["%s"]}""".formatted(due, first))
                .andExpect(status().isConflict());
        api.getWith(s, "/api/v1/routes/available-orders").andExpect(jsonPath("$.length()").value(0));
        api.getWith(s, "/api/v1/orders/" + first).andExpect(jsonPath("$.routeNumber").value("RUT-1"));
        api.getWith(s, "/api/v1/orders").andExpect(jsonPath("$.content[0].routeNumber").value("RUT-1"));

        // Cambiar el orden: la tercera primero
        String reordered = body(api.putWith(s, "/api/v1/routes/" + route + "/orders", """
                {"orderIds":["%s","%s","%s"]}""".formatted(third, first, second)).andExpect(status().isOk()));
        assertThat((String) JsonPath.read(reordered, "$.stops[0].order.id")).isEqualTo(third.toString());

        // Mientras la ruta está afuera el inventario no baja
        assertThat(pos.stock(s, rice)).isEqualByComparingTo("100");

        // Vuelve el repartidor. Sin caja abierta no se registra el efectivo.
        String firstOrder = body(api.getWith(s, "/api/v1/orders/" + first));
        List<String> firstItems = JsonPath.read(firstOrder, "$.items[*].id");
        deliver(s, route, first, firstItems, "[{\"paymentMethodId\":\"%s\",\"amount\":100000}]".formatted(CASH),
                "[]", key()).andExpect(status().is(422));
        pos.openCash(s, CAJA_1, "0");

        // 1. Don José recibió todo y pagó en efectivo
        String key1 = key();
        deliver(s, route, first, firstItems, "[{\"paymentMethodId\":\"%s\",\"amount\":100000}]".formatted(CASH),
                "[]", key1).andExpect(status().isOk());
        String again = body(deliver(s, route, first, firstItems,
                "[{\"paymentMethodId\":\"%s\",\"amount\":100000}]".formatted(CASH), "[]", key1)
                .andExpect(status().isOk()));
        assertThat((String) JsonPath.read(again, "$.stops[1].result")).isEqualTo("DELIVERED");
        assertThat(((List<?>) JsonPath.read(again, "$.stops[1].saleNumbers")).size()).isEqualTo(1);

        // 2. La Esquina recibió 8 de 10 arroces y el aceite; paga 100.000 por transferencia y el resto fiado
        String secondOrder = body(api.getWith(s, "/api/v1/orders/" + second));
        List<String> secondItems = JsonPath.read(secondOrder, "$.items[*].id");
        deliver(s, route, second, secondItems, "[]", """
                [{"itemId":"%s","quantity":11}]""".formatted(secondItems.get(0)), key())
                .andExpect(status().is(422)).andExpect(jsonPath("$.detail", containsString("no se puede entregar más")));
        String partial = body(deliver(s, route, second, secondItems, """
                [{"paymentMethodId":"%s","amount":100000,"reference":"Nequi 123"},
                 {"paymentMethodId":"%s","amount":80000}]""".formatted(TRANSFER, CREDIT), """
                [{"itemId":"%s","quantity":8}]""".formatted(secondItems.get(0)), key()).andExpect(status().isOk()));
        assertThat((String) JsonPath.read(partial, "$.stops[2].result")).isEqualTo("PARTIAL");
        assertThat((String) JsonPath.read(partial, "$.stops[2].order.status")).isEqualTo("OPEN");
        assertThat(number(partial, "$.stops[2].order.pendingTotal")).isEqualByComparingTo("20000");
        assertThat(number(partial, "$.stops[2].order.total")).isEqualByComparingTo("200000");
        assertThat(pos.stock(s, rice)).isEqualByComparingTo("82");
        assertThat(pos.stock(s, oil)).isEqualByComparingTo("45");

        // 3. Doña Rosa no estaba: no se entrega (con motivo) y el aceite no sale del inventario
        api.postWith(s, "/api/v1/routes/" + route + "/orders/" + third + "/not-delivered", "{\"reason\":\"\"}")
                .andExpect(status().is(400));
        api.postWith(s, "/api/v1/routes/" + route + "/orders/" + third + "/not-delivered",
                "{\"reason\":\"Cerrado\"}").andExpect(status().isOk());
        api.postWith(s, "/api/v1/routes/" + route + "/orders/" + first + "/not-delivered",
                "{\"reason\":\"x\"}").andExpect(status().isConflict());

        // Cierre: lo que entregó el repartidor y lo que quedó pendiente
        String closed = body(api.postWith(s, "/api/v1/routes/" + route + "/close", "{}").andExpect(status().isOk()));
        assertThat((String) JsonPath.read(closed, "$.status")).isEqualTo("CLOSED");
        assertThat(((Number) JsonPath.read(closed, "$.totals.delivered")).intValue()).isEqualTo(1);
        assertThat(((Number) JsonPath.read(closed, "$.totals.partial")).intValue()).isEqualTo(1);
        assertThat(((Number) JsonPath.read(closed, "$.totals.notDelivered")).intValue()).isEqualTo(1);
        assertThat(number(closed, "$.totals.cash")).isEqualByComparingTo("100000");
        assertThat(number(closed, "$.totals.deliveredValue")).isEqualByComparingTo("280000");
        assertThat(pos.stock(s, oil)).isEqualByComparingTo("45");
        api.postWith(s, "/api/v1/routes/" + route + "/close", "{}").andExpect(status().isConflict());

        // Lo que no se entregó queda listo para otra ruta
        String next = body(api.getWith(s, "/api/v1/routes/available-orders").andExpect(status().isOk()));
        List<String> ids = JsonPath.read(next, "$[*].id");
        assertThat(ids).containsExactlyInAnyOrder(second.toString(), third.toString());
        api.getWith(s, "/api/v1/orders/" + third).andExpect(jsonPath("$.routeNumber").doesNotExist());
        api.getWith(s, "/api/v1/routes?filter=CLOSED").andExpect(jsonPath("$.totalElements").value(1));
    }

    // ---------------------------------------------------------------- apoyo

    private LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Bogota"));
    }

    private UUID customer(Session s, String document, String first, String last, int creditLimit) throws Exception {
        return id(api.postWith(s, "/api/v1/customers", """
                {"personType":"NATURAL","documentType":"CC","documentNumber":"%s","firstNames":"%s","lastNames":"%s",
                 "phone":"3001234567","creditLimit":%d}
                """.formatted(document, first, last, creditLimit)).andExpect(status().isCreated()), "$.id");
    }

    private UUID order(Session s, UUID customer, String due, String address, UUID product, String quantity,
                       UUID other, String otherQuantity) throws Exception {
        String extra = other == null ? "" : ",{\"productId\":\"%s\",\"quantity\":%s,\"unitPrice\":20000}"
                .formatted(other, otherQuantity);
        String price = other == null && quantity.equals("2") ? "20000" : "10000";
        return id(api.postWith(s, "/api/v1/orders", """
                {"customerId":"%s","dueDate":"%s","address":%s,
                 "items":[{"productId":"%s","quantity":%s,"unitPrice":%s}%s]}
                """.formatted(customer, due, address == null ? "null" : "\"" + address + "\"", product, quantity,
                price, extra)).andExpect(status().isCreated()), "$.id");
    }

    private ResultActions deliver(Session s, UUID route, UUID order, List<String> items, String payments,
                                  String quantities, String key) throws Exception {
        String ids = String.join(",", items.stream().map(i -> "\"" + i + "\"").toList());
        return api.postWithHeaders(s, "/api/v1/routes/" + route + "/orders/" + order + "/deliver", """
                {"itemIds":[%s],"payments":%s,"quantities":%s}
                """.formatted(ids, payments, quantities), "Idempotency-Key", key);
    }
}
