package com.poshibrido.whatsapp.application;

import com.poshibrido.mail.MailTemplates;
import com.poshibrido.mail.Mailer;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Conversation;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Avisos de la línea de atención (decisión 391). Antes solo llegaba un correo a soporte cuando Aska pasaba una
 * conversación a una persona; ahora cada persona de la consola elige de qué le avisan y por dónde:
 * <ul>
 *   <li>Qué: nada ({@code OFF}), solo lo que necesita a una persona ({@code HANDOFF}: Aska la pasó, o el cliente
 *   escribió de nuevo en una conversación que atiende una persona) o además cada conversación nueva ({@code ALL}).</li>
 *   <li>Por dónde: su correo y su WhatsApp personal (con la plantilla {@code xaska_aviso_atencion} aprobada en Meta,
 *   porque XASKA le escribe primero), con horas de silencio para el WhatsApp.</li>
 * </ul>
 * El correo de siempre a soporte (decisión 362) sigue igual. Los avisos del navegador los da la consola abierta.
 */
@Slf4j
@Service
public class WhatsAppAlerts {

    /** Qué pasó en la conversación. */
    public enum Event { NEW, HANDOFF, REPLY }

    /** Lo que eligió una persona; sin elegir, solo lo que necesita a una persona y por ningún canal. */
    public record Prefs(String events, boolean email, boolean whatsapp, String whatsappPhone, Integer quietFrom,
                        Integer quietTo) {

        public static final Prefs DEFAULT = new Prefs("HANDOFF", false, false, null, null, null);
    }

    /** A quién se avisó y por dónde (para la prueba desde la consola). */
    public record Sent(List<String> channels, List<String> problems) {
    }

    /** Un cliente que escribe varias veces seguidas a una persona genera un solo aviso cada tanto. */
    static final Duration REPLY_QUIET = Duration.ofMinutes(10);
    static final int SNIPPET = 160;
    static final ZoneId ZONE = ZoneId.of("America/Bogota");

    private final JdbcTemplate jdbc;
    private final WhatsAppClient client;
    private final WhatsAppProperties properties;
    private final MailTemplates templates;
    private final Mailer mailer;
    private final Clock clock;
    private final Map<UUID, Instant> lastReply = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "whatsapp-alerts");
        thread.setDaemon(true);
        return thread;
    });

    @Autowired
    public WhatsAppAlerts(DataSource dataSource, WhatsAppClient client, WhatsAppProperties properties,
                          MailTemplates templates, Mailer mailer) {
        this(dataSource, client, properties, templates, mailer, Clock.system(ZONE));
    }

    WhatsAppAlerts(DataSource dataSource, WhatsAppClient client, WhatsAppProperties properties, MailTemplates templates,
                   Mailer mailer, Clock clock) {
        this.jdbc = new JdbcTemplate(dataSource);
        this.client = client;
        this.properties = properties;
        this.templates = templates;
        this.mailer = mailer;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ preferencias

    public Prefs prefs(UUID userId) {
        return jdbc.query("""
                SELECT events, by_email, by_whatsapp, whatsapp_phone, quiet_from, quiet_to
                FROM platform.wa_alert_prefs WHERE user_id = ?""",
                (rs, n) -> new Prefs(rs.getString(1), rs.getBoolean(2), rs.getBoolean(3), rs.getString(4),
                        (Integer) rs.getObject(5), (Integer) rs.getObject(6)), userId)
                .stream().findFirst().orElse(Prefs.DEFAULT);
    }

    public Prefs save(UUID userId, Prefs input) {
        String events = input.events() == null ? "HANDOFF" : input.events().strip().toUpperCase();
        if (!List.of("OFF", "HANDOFF", "ALL").contains(events)) {
            throw new BusinessRuleException("Elige de qué quieres que te avisemos.");
        }
        String phone = normalizePhone(input.whatsappPhone());
        if (input.whatsapp() && phone == null) {
            throw new BusinessRuleException("Escribe el celular donde quieres recibir los avisos por WhatsApp.");
        }
        if (phone != null && phone.equals(WhatsAppAgent.XASKA_WHATSAPP)) {
            throw new BusinessRuleException("Usa tu celular personal: el 324 es la línea que atiende Aska.");
        }
        Integer from = input.quietFrom();
        Integer to = input.quietTo();
        if (from == null || to == null || from.equals(to)) {
            from = null;
            to = null;
        } else if (from < 0 || from > 23 || to < 0 || to > 23) {
            throw new BusinessRuleException("Las horas de silencio van de 0 a 23.");
        }
        jdbc.update("""
                INSERT INTO platform.wa_alert_prefs (user_id, events, by_email, by_whatsapp, whatsapp_phone, quiet_from,
                                                     quiet_to, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, now())
                ON CONFLICT (user_id) DO UPDATE SET events = EXCLUDED.events, by_email = EXCLUDED.by_email,
                    by_whatsapp = EXCLUDED.by_whatsapp, whatsapp_phone = EXCLUDED.whatsapp_phone,
                    quiet_from = EXCLUDED.quiet_from, quiet_to = EXCLUDED.quiet_to, updated_at = now()""",
                userId, events, input.email(), input.whatsapp(), phone, from, to);
        return prefs(userId);
    }

    /**
     * Celular colombiano o internacional, solo números: 3001234567 queda 573001234567; con +57 o 57 adelante, igual.
     * Vacío es null; algo que no parece un celular es un error.
     */
    static String normalizePhone(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String digits = raw.replaceAll("\\D", "");
        if (digits.length() == 10 && digits.startsWith("3")) {
            digits = "57" + digits;
        }
        if (digits.length() < 11 || digits.length() > 15) {
            throw new BusinessRuleException("El celular no parece válido: escríbelo con 10 dígitos, por ejemplo 3001234567.");
        }
        return digits;
    }

    // ------------------------------------------------------------------ avisos

    /** Avisa lo que pasó a quienes lo pidieron. No falla nunca: un aviso que no sale no frena la conversación. */
    public void notify(Conversation conversation, Event event, String text) {
        if (event == Event.REPLY && !replyDue(conversation.id())) {
            return;
        }
        Runnable job = () -> deliver(conversation, event, text);
        if (properties.background()) {
            executor.submit(job);
        } else {
            job.run();
        }
    }

    /** Un aviso de prueba por los canales que eligió esta persona. */
    public Sent test(UUID userId) {
        Recipient me = recipients().stream().filter(r -> r.userId().equals(userId)).findFirst()
                .orElseThrow(() -> new BusinessRuleException("Solo quien atiende la consola recibe avisos."));
        if (!me.prefs().email() && !me.prefs().whatsapp()) {
            throw new BusinessRuleException("Activa el correo o el WhatsApp para probar los avisos.");
        }
        List<String> channels = new ArrayList<>();
        List<String> problems = new ArrayList<>();
        String who = "Prueba de avisos";
        String what = "es un aviso de prueba de la consola";
        String snippet = "Si te llegó, los avisos funcionan.";
        if (me.prefs().email()) {
            mailer.send(templates.whatsappAlert(me.email(), who, null, what, snippet, null));
            channels.add("correo");
        }
        if (me.prefs().whatsapp()) {
            try {
                client.sendTemplate(me.prefs().whatsappPhone(), properties.alert(), properties.language(),
                        List.of(who, what, snippet));
                channels.add("WhatsApp");
            } catch (WhatsAppClient.SendException ex) {
                problems.add("WhatsApp: " + ex.getMessage());
            }
        }
        return new Sent(channels, problems);
    }

    private boolean replyDue(UUID conversationId) {
        Instant now = clock.instant();
        Instant last = lastReply.get(conversationId);
        if (last != null && last.isAfter(now.minus(REPLY_QUIET))) {
            return false;
        }
        lastReply.put(conversationId, now);
        if (lastReply.size() > 5_000) {
            lastReply.entrySet().removeIf(e -> e.getValue().isBefore(now.minus(REPLY_QUIET)));
        }
        return true;
    }

    private void deliver(Conversation conversation, Event event, String text) {
        try {
            String who = who(conversation);
            String contact = contact(conversation);
            String what = phrase(conversation, event);
            String snippet = snippet(text);
            int hour = clock.instant().atZone(ZONE).getHour();
            for (Recipient r : recipients()) {
                if (!wants(r.prefs().events(), event)) {
                    continue;
                }
                if (r.prefs().email()) {
                    mailer.send(templates.whatsappAlert(r.email(), who, contact, what, snippet,
                            conversation.id().toString()));
                }
                if (r.prefs().whatsapp() && r.prefs().whatsappPhone() != null
                        && !quiet(r.prefs().quietFrom(), r.prefs().quietTo(), hour)) {
                    try {
                        client.sendTemplate(r.prefs().whatsappPhone(), properties.alert(), properties.language(),
                                List.of(contact == null ? who : who + " (" + contact + ")", what, snippet));
                    } catch (WhatsAppClient.SendException ex) {
                        log.warn("No se pudo avisar por WhatsApp a quien atiende: {}", ex.getMessage());
                    }
                }
            }
        } catch (RuntimeException ex) {
            log.error("No se pudieron enviar los avisos de la línea de atención", ex);
        }
    }

    static boolean wants(String events, Event event) {
        return switch (events) {
            case "ALL" -> true;
            case "HANDOFF" -> event != Event.NEW;
            default -> false;
        };
    }

    /** Silencio de 22 a 7: de las 22:00 a las 6:59. Si las horas no cruzan la medianoche, el tramo normal. */
    static boolean quiet(Integer from, Integer to, int hour) {
        if (from == null || to == null || from.equals(to)) {
            return false;
        }
        return from < to ? hour >= from && hour < to : hour >= from || hour < to;
    }

    static String phrase(Conversation c, Event event) {
        String where = c.web() ? "en el chat de xaska.co" : "por WhatsApp";
        return switch (event) {
            case NEW -> "escribió " + where;
            case HANDOFF -> "necesita que le responda una persona " + where;
            case REPLY -> "escribió de nuevo " + where + " y la atiende una persona";
        };
    }

    static String who(Conversation c) {
        if (c.leadName() != null) {
            return c.leadName();
        }
        if (c.profileName() != null) {
            return c.profileName();
        }
        return c.web() ? "Alguien en xaska.co" : "Alguien";
    }

    static String contact(Conversation c) {
        if (c.web()) {
            return c.leadPhone() == null ? null : "+" + c.leadPhone();
        }
        return c.phone() != null ? "+" + c.phone() : null;
    }

    /**
     * El mensaje en una línea para la plantilla de Meta, que no acepta saltos de línea, tabulaciones ni más de cuatro
     * espacios seguidos.
     */
    static String snippet(String text) {
        if (text == null || text.isBlank()) {
            return "(sin texto)";
        }
        String one = text.replaceAll("\\s+", " ").strip();
        return one.length() > SNIPPET ? one.substring(0, SNIPPET - 1) + "…" : one;
    }

    private record Recipient(UUID userId, String email, Prefs prefs) {
    }

    /** Quienes atienden la consola (hoy, los administradores de plataforma activos) con lo que eligieron. */
    private List<Recipient> recipients() {
        return jdbc.query("""
                SELECT u.id, u.email, coalesce(p.events, 'HANDOFF'), coalesce(p.by_email, FALSE),
                       coalesce(p.by_whatsapp, FALSE), p.whatsapp_phone, p.quiet_from, p.quiet_to
                FROM platform.users u LEFT JOIN platform.wa_alert_prefs p ON p.user_id = u.id
                WHERE u.platform_admin AND u.status = 'ACTIVE'""",
                (rs, n) -> new Recipient(rs.getObject(1, UUID.class), rs.getString(2),
                        new Prefs(rs.getString(3), rs.getBoolean(4), rs.getBoolean(5), rs.getString(6),
                                (Integer) rs.getObject(7), (Integer) rs.getObject(8))));
    }
}
