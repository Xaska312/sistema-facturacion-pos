package com.poshibrido.ai.application;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** El manual de uso para Aska (decisión 357), con el JSON que exporta el frontend. */
class AskaManualTest {

    private final AskaManual manual = new AskaManual();

    @Test
    @SuppressWarnings("unchecked")
    void findsHowToDoThingsInTheAppWithItsStepsAndLink() {
        assertThat(manual.size()).isGreaterThan(50);
        List<Map<String, Object>> found = (List<Map<String, Object>>) manual.search("¿Cómo anulo una venta?");
        assertThat(found).isNotEmpty().hasSizeLessThanOrEqualTo(3);
        assertThat(found.getFirst().get("titulo").toString()).containsIgnoringCase("anular");
        assertThat(found.getFirst().get("enlace").toString()).startsWith("https://app.xaska.co/manual#");
        assertThat((List<String>) found.getFirst().get("pasos")).isNotEmpty();
        List<Map<String, Object>> close = (List<Map<String, Object>>) manual.search("cierre de caja");
        assertThat(close).extracting(m -> m.get("enlace").toString()).anyMatch(l -> l.endsWith("#cerrar-caja"));
    }

    /** Decisión 397: preguntas reales que antes traían la sección equivocada (o ninguna). */
    @Test
    void findsTheRightSectionForHowPeopleAsk() {
        assertThat(first("¿cómo agrego mi logo?")).isEqualTo("logo-y-tiquete");
        assertThat(first("dividir la cuenta")).isEqualTo("cobrar-mesa");
        assertThat(first("como hago un domicilio")).isEqualTo("domicilios");
        assertThat(first("un cliente me hizo una devolución")).isEqualTo("devolucion-cliente");
        assertThat(first("¿puedo registrar mi negocio solo con RUT, sin Cámara de Comercio?")).isEqualTo("negocio-informal");
        assertThat(first("factura electrónica")).isEqualTo("factura-electronica");
        assertThat(first("inventario")).isEqualTo("existencias");
        assertThat(first("como creo un producto")).isEqualTo("crear-producto");
        assertThat(first("registrar una venta")).isEqualTo("registrar-venta");
    }

    @SuppressWarnings("unchecked")
    private String first(String query) {
        String link = ((List<Map<String, Object>>) manual.search(query)).getFirst().get("enlace").toString();
        return link.substring(link.indexOf('#') + 1);
    }

    @Test
    void readsWordsWithoutAccentsOrFillers() {
        assertThat(AskaManual.words("¿Cómo ANULO una venta?")).containsExactly("anul", "vent");
        assertThat(AskaManual.words("anulación")).containsExactly("anula");
        assertThat(AskaManual.words("devolución")).contains("devol", "anul");
        assertThat(manual.search("xyzzy").toString()).contains("no tiene nada");
        assertThatThrownBy(() -> manual.search(" ")).hasMessageContaining("Falta");
    }
}
