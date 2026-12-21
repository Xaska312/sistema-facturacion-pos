package com.poshibrido.tenancy;

import com.poshibrido.support.IntegrationTest;
import com.poshibrido.support.TestApi.Joined;
import com.poshibrido.support.TestApi.Owned;
import com.poshibrido.support.TestApi.Session;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Cambiar el nombre comercial y la razón social (decisión 403): solo el dueño, una vez cada 30 días; el nombre nuevo
 * sale en el encabezado de los documentos y el cambio queda en la auditoría del negocio.
 */
class BusinessNamesIT extends IntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void ownerRenamesOnceEveryThirtyDays() throws Exception {
        Owned owner = api.newTenant("nombres");
        Session s = owner.tenant();

        api.getWith(s, "/api/v1/business-profile/names").andExpect(status().isOk())
                .andExpect(jsonPath("$.canEdit").value(true))
                .andExpect(jsonPath("$.nextChangeAt").value(nullValue()));

        // Los mismos nombres no cuentan como cambio.
        String legal = jdbc.queryForObject("select legal_name from platform.tenants where id = ?", String.class,
                owner.tenantId());
        String trade = jdbc.queryForObject("select trade_name from platform.tenants where id = ?", String.class,
                owner.tenantId());
        api.putWith(s, "/api/v1/business-profile/names",
                "{\"legalName\":\"" + legal + "\",\"tradeName\":\"" + trade + "\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.nextChangeAt").value(nullValue()));

        // Un cajero lo ve pero no lo cambia.
        Joined cashier = api.joinAs(s, owner.tenantId(), "CASHIER");
        api.getWith(cashier.session(), "/api/v1/business-profile/names").andExpect(jsonPath("$.canEdit").value(false));
        api.putWith(cashier.session(), "/api/v1/business-profile/names",
                "{\"legalName\":\"Otra S.A.S.\",\"tradeName\":\"Otra\"}").andExpect(status().isForbidden());

        // El dueño lo cambia: sale en el encabezado de los documentos y en la auditoría.
        api.putWith(s, "/api/v1/business-profile/names",
                "{\"legalName\":\"  Minimercado  La Esquina S.A.S. \",\"tradeName\":\"La Esquina Express\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.legalName").value("Minimercado La Esquina S.A.S."))
                .andExpect(jsonPath("$.tradeName").value("La Esquina Express"))
                .andExpect(jsonPath("$.nextChangeAt").value(notNullValue()));
        api.getWith(s, "/api/v1/branding/header").andExpect(status().isOk())
                .andExpect(jsonPath("$.businessName").value("La Esquina Express"));
        String schema = jdbc.queryForObject("select schema_name from platform.tenants where id = ?", String.class,
                owner.tenantId());
        Integer audited = jdbc.queryForObject("select count(*) from " + schema
                + ".audit_log where action = 'BUSINESS_RENAMED' and after_data->>'tradeName' = 'La Esquina Express'",
                Integer.class);
        org.assertj.core.api.Assertions.assertThat(audited).isEqualTo(1);

        // Antes de 30 días no se puede otra vez; vacío tampoco.
        api.putWith(s, "/api/v1/business-profile/names", "{\"legalName\":\"Otra S.A.S.\",\"tradeName\":\"Otra\"}")
                .andExpect(status().is(422))
                .andExpect(jsonPath("$.detail", containsString("Puedes volver a cambiarlo desde el")));

        // Pasados los 30 días, sí.
        jdbc.update("update platform.tenants set names_changed_at = now() - interval '31 days' where id = ?",
                owner.tenantId());
        api.putWith(s, "/api/v1/business-profile/names", "{\"legalName\":\"Otra S.A.S.\",\"tradeName\":\"Otra\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tradeName").value("Otra"));
        api.putWith(s, "/api/v1/business-profile/names", "{\"legalName\":\" \",\"tradeName\":\"Otra\"}")
                .andExpect(status().is(400));
    }
}
