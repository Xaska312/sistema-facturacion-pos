package com.poshibrido.whatsapp.application;

import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.whatsapp.application.WhatsAppAlerts.Event;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Reglas de los avisos de la línea de atención (decisión 391). */
class WhatsAppAlertsTest {

    @Test
    void choosesWhatToAlert() {
        assertThat(WhatsAppAlerts.wants("ALL", Event.NEW)).isTrue();
        assertThat(WhatsAppAlerts.wants("HANDOFF", Event.NEW)).isFalse();
        assertThat(WhatsAppAlerts.wants("HANDOFF", Event.HANDOFF)).isTrue();
        assertThat(WhatsAppAlerts.wants("HANDOFF", Event.REPLY)).isTrue();
        assertThat(WhatsAppAlerts.wants("OFF", Event.HANDOFF)).isFalse();
    }

    @Test
    void quietHoursCanCrossMidnight() {
        assertThat(WhatsAppAlerts.quiet(22, 7, 23)).isTrue();
        assertThat(WhatsAppAlerts.quiet(22, 7, 3)).isTrue();
        assertThat(WhatsAppAlerts.quiet(22, 7, 7)).isFalse();
        assertThat(WhatsAppAlerts.quiet(22, 7, 12)).isFalse();
        assertThat(WhatsAppAlerts.quiet(13, 15, 14)).isTrue();
        assertThat(WhatsAppAlerts.quiet(null, null, 3)).isFalse();
    }

    @Test
    void normalizesColombianCellphones() {
        assertThat(WhatsAppAlerts.normalizePhone("300 123 4567")).isEqualTo("573001234567");
        assertThat(WhatsAppAlerts.normalizePhone("+57 300-123-4567")).isEqualTo("573001234567");
        assertThat(WhatsAppAlerts.normalizePhone(" ")).isNull();
        assertThatThrownBy(() -> WhatsAppAlerts.normalizePhone("12345")).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void theSnippetIsOneShortLineForTheMetaTemplate() {
        assertThat(WhatsAppAlerts.snippet("Hola\n\n   ¿cuánto   vale?")).isEqualTo("Hola ¿cuánto vale?");
        assertThat(WhatsAppAlerts.snippet("a".repeat(300))).hasSize(WhatsAppAlerts.SNIPPET).endsWith("…");
        assertThat(WhatsAppAlerts.snippet(null)).isEqualTo("(sin texto)");
    }
}
