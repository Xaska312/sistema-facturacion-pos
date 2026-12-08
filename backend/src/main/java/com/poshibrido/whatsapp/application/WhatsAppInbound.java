package com.poshibrido.whatsapp.application;

import com.poshibrido.whatsapp.application.WhatsAppConversations.Conversation;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Status;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Lo que llega de Meta al webhook (decisión 362): guarda cada mensaje y, si la conversación está con el agente, le
 * responde. Se procesa en segundo plano para contestarle a Meta de una vez (si tarda, Meta reenvía el aviso).
 * <p>
 * La gente escribe en ráfagas ("Un producto" / "Y precios" / "Mayorista"): el agente espera unos segundos y responde
 * solo al último mensaje, con todos los anteriores en el historial, y nunca responde dos veces a la vez en la misma
 * conversación (decisión 363).
 */
@Slf4j
@Service
public class WhatsAppInbound {

    /** Tope de respuestas del agente por conversación en un día; al pasarlo, la atiende una persona. */
    static final int DAILY_BOT_REPLIES = 40;
    static final int MAX_INBOUND = 2000;
    static final String ONLY_TEXT = "Por ahora solo leo mensajes de texto 🙈 ¿Me lo cuentas por escrito?";
    /** Cuánto se espera a que la persona termine de escribir antes de responder (solo en segundo plano). */
    static final Duration DEBOUNCE = Duration.ofSeconds(6);

    private final WhatsAppConversations conversations;
    private final WhatsAppAgent agent;
    private final WhatsAppClient client;
    private final WhatsAppProperties properties;
    private final WhatsAppClosing closing;
    private final WhatsAppAlerts alerts;
    private final ScheduledExecutorService executor = Executors.newScheduledThreadPool(2, runnable -> {
        Thread thread = new Thread(runnable, "whatsapp-agent");
        thread.setDaemon(true);
        return thread;
    });
    /** Un candado por conversación: una sola respuesta a la vez. */
    private final Map<UUID, Object> locks = new ConcurrentHashMap<>();

    public WhatsAppInbound(WhatsAppConversations conversations, WhatsAppAgent agent, WhatsAppClient client,
                           WhatsAppProperties properties, WhatsAppClosing closing, WhatsAppAlerts alerts) {
        this.closing = closing;
        this.alerts = alerts;
        this.conversations = conversations;
        this.agent = agent;
        this.client = client;
        this.properties = properties;
    }

    /**
     * Un mensaje entrante ya leído del aviso de Meta. {@code from} (el número) puede faltar si la persona usa nombre de
     * usuario en WhatsApp; {@code userId} (BSUID) llega siempre desde 2026 (decisión 368). Si tocó una opción de
     * una lista (la calificación, decisión 375), {@code replyId} es su id y {@code text} su título.
     */
    public record Incoming(String from, String userId, String waMessageId, String profileName, String type,
                           String text, String replyId) {

        public Incoming(String from, String userId, String waMessageId, String profileName, String type, String text) {
            this(from, userId, waMessageId, profileName, type, text, null);
        }
    }

    /** Recibe el aviso (ya con la firma comprobada). */
    public void accept(Map<String, Object> payload) {
        List<Incoming> messages = parse(payload);
        if (messages.isEmpty()) {
            return;
        }
        Runnable job = () -> messages.forEach(this::handle);
        if (properties.background()) {
            executor.submit(job);
        } else {
            job.run();
        }
    }

    void handle(Incoming in) {
        try {
            boolean text = ("text".equals(in.type()) || "interactive".equals(in.type()))
                    && in.text() != null && !in.text().isBlank();
            String body = text ? clip(in.text()) : "[" + in.type() + "]";
            if (closing.answer(in, body)) {
                return;
            }
            Optional<Conversation> before = conversations.find(in.from(), in.userId());
            Optional<Conversation> stored = conversations.inbound(in.from(), in.userId(), in.profileName(),
                    in.waMessageId(), body);
            stored.ifPresent(c -> alertFor(before, c, body));
            if (stored.isEmpty() || stored.get().status() != Status.BOT) {
                return;
            }
            UUID id = stored.get().id();
            if (properties.background()) {
                executor.schedule(() -> respond(id, in.waMessageId(), text), DEBOUNCE.toMillis(), TimeUnit.MILLISECONDS);
            } else {
                respond(id, in.waMessageId(), text);
            }
        } catch (RuntimeException ex) {
            log.error("No se pudo procesar un mensaje de WhatsApp", ex);
        }
    }

    /**
     * Avisos de la línea (decisión 391): primera vez que escribe (o vuelve tras cerrarse) es una conversación nueva;
     * si la atiende una persona, que escribió de nuevo.
     */
    private void alertFor(Optional<Conversation> before, Conversation now, String body) {
        if (before.isEmpty() || before.get().status() == Status.CLOSED) {
            alerts.notify(now, WhatsAppAlerts.Event.NEW, body);
        } else if (now.status() == Status.HUMAN) {
            alerts.notify(now, WhatsAppAlerts.Event.REPLY, body);
        }
    }

    /** Responde si el mensaje sigue siendo el último de la persona y la conversación sigue con el agente. */
    public void respond(UUID conversationId, String waMessageId, boolean text) {
        try {
            synchronized (locks.computeIfAbsent(conversationId, k -> new Object())) {
                if (!still(conversationId, waMessageId)) {
                    return;
                }
                Conversation conversation = conversations.get(conversationId);
                if (conversation.status() != Status.BOT) {
                    return;
                }
                if (conversations.botRepliesSince(conversationId, Instant.now().minus(Duration.ofDays(1)))
                        >= DAILY_BOT_REPLIES) {
                    agent.handoff(conversation, "La conversación pasó el tope de respuestas del asistente en un día.", null);
                    return;
                }
                if (!text) {
                    send(conversation, ONLY_TEXT);
                    return;
                }
                WhatsAppAgent.Reply reply = agent.reply(conversation);
                // Si escribió otra vez mientras se pensaba la respuesta, la da el mensaje nuevo (con todo el contexto),
                // salvo que esta ya pasó la conversación a una persona: eso sí hay que decírselo.
                if (reply.handedOff() || still(conversationId, waMessageId)) {
                    send(conversation, reply.text());
                    if (reply.closed() && !reply.handedOff()) {
                        closing.close(conversation, "BOT");
                    }
                }
            }
        } catch (RuntimeException ex) {
            log.error("No se pudo responder un mensaje de WhatsApp", ex);
        }
    }

    private boolean still(UUID conversationId, String waMessageId) {
        return waMessageId == null || waMessageId.equals(conversations.latestInbound(conversationId));
    }

    private void send(Conversation conversation, String text) {
        try {
            String id = client.sendText(conversation.target(), text);
            conversations.outbound(conversation.id(), "BOT", text, id);
        } catch (WhatsAppClient.SendException ex) {
            log.warn("No se pudo responder por WhatsApp: {}", ex.getMessage());
        }
    }

    /** Los mensajes de un aviso de Meta: {@code entry[].changes[].value.messages[]} (los estados se ignoran). */
    @SuppressWarnings("unchecked")
    static List<Incoming> parse(Map<String, Object> payload) {
        if (payload == null || !"whatsapp_business_account".equals(payload.get("object"))) {
            return List.of();
        }
        List<Incoming> out = new java.util.ArrayList<>();
        for (Object entry : list(payload.get("entry"))) {
            for (Object change : list(((Map<String, Object>) entry).get("changes"))) {
                Map<String, Object> value = map(((Map<String, Object>) change).get("value"));
                String name = null;
                for (Object contact : list(value.get("contacts"))) {
                    Map<String, Object> profile = map(map(contact).get("profile"));
                    if (profile.get("name") != null) {
                        name = String.valueOf(profile.get("name"));
                    } else if (profile.get("username") != null) {
                        name = "@" + profile.get("username");
                    }
                }
                for (Object raw : list(value.get("messages"))) {
                    Map<String, Object> m = map(raw);
                    String from = m.get("from") == null ? null : String.valueOf(m.get("from")).replaceAll("\\D", "");
                    if (from != null && (from.isEmpty() || from.length() > 20)) {
                        from = null;
                    }
                    String userId = userId(m.get("from_user_id"));
                    if (from == null && userId == null) {
                        log.warn("Mensaje de WhatsApp sin número ni identificador de usuario: se ignora");
                        continue;
                    }
                    String type = m.get("type") == null ? "unknown" : String.valueOf(m.get("type"));
                    String text = "text".equals(type) ? str(map(m.get("text")).get("body")) : null;
                    String replyId = null;
                    if ("interactive".equals(type)) {
                        Map<String, Object> interactive = map(m.get("interactive"));
                        Map<String, Object> reply = map(interactive.get("list_reply"));
                        if (reply.isEmpty()) {
                            reply = map(interactive.get("button_reply"));
                        }
                        replyId = str(reply.get("id"));
                        text = str(reply.get("title"));
                    }
                    out.add(new Incoming(from, userId, str(m.get("id")), name, type, text, replyId));
                }
            }
        }
        return out;
    }

    /** El identificador de usuario de WhatsApp (BSUID): "CO." y hasta 128 letras o números. */
    static String userId(Object value) {
        if (value == null) {
            return null;
        }
        String v = String.valueOf(value).strip();
        return v.matches("[A-Z]{2}(\\.[A-Z]{3})?\\.[A-Za-z0-9]{1,128}") ? v : null;
    }

    private static String clip(String text) {
        String t = text.strip();
        return t.length() > MAX_INBOUND ? t.substring(0, MAX_INBOUND) : t;
    }

    private static List<?> list(Object value) {
        return value instanceof List<?> l ? l : List.of();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
