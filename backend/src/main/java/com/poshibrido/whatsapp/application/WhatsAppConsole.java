package com.poshibrido.whatsapp.application;

import com.poshibrido.ai.application.AnthropicMessages;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Conversation;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Detail;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Status;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/** Lo que hace alguien de XASKA desde la consola de plataforma con las conversaciones de WhatsApp (decisión 362). */
@Service
@RequiredArgsConstructor
public class WhatsAppConsole {

    private final WhatsAppConversations conversations;
    private final WhatsAppClient client;
    private final WhatsAppProperties properties;
    private final AnthropicMessages ai;
    private final WhatsAppClosing closing;

    /** Si el agente puede recibir, enviar y pensar, para el aviso de la pantalla. */
    public record State(boolean receives, boolean sends, boolean ai) {
    }

    public State state() {
        return new State(properties.receives(), properties.sends(), ai.available());
    }

    /** Responde una persona de XASKA: la conversación queda con ella (el agente deja de responder). */
    public Detail reply(UUID id, String text) {
        if (text == null || text.isBlank()) {
            throw new BusinessRuleException("Escribe el mensaje.");
        }
        Conversation conversation = conversations.get(id);
        conversations.requireWindow(conversation);
        String body = text.strip();
        String waId = null;
        if (!conversation.web()) {
            try {
                waId = client.sendText(conversation.target(), body);
            } catch (WhatsAppClient.SendException ex) {
                throw new BusinessRuleException(ex.getMessage());
            }
        }
        // En el chat de xaska.co no hay a dónde enviarlo: queda guardado y el chat lo muestra al consultar.
        conversations.outbound(id, "HUMAN", body, waId);
        if (conversation.status() != Status.HUMAN) {
            conversations.setStatus(id, Status.HUMAN);
        }
        return conversations.detail(id);
    }

    /** Un archivo que se puede enviar por WhatsApp: su tipo para Meta y si va como documento o imagen. */
    record AttachmentType(String mime, String kind, long maxBytes) {
    }

    static final long MAX_DOCUMENT = 10L * 1024 * 1024;
    /** Meta no acepta imágenes de más de 5 MB. */
    static final long MAX_IMAGE = 5L * 1024 * 1024;
    static final int MAX_CAPTION = 1000;
    private static final java.util.Map<String, AttachmentType> ATTACHMENTS = java.util.Map.of(
            "pdf", new AttachmentType("application/pdf", "document", MAX_DOCUMENT),
            "jpg", new AttachmentType("image/jpeg", "image", MAX_IMAGE),
            "jpeg", new AttachmentType("image/jpeg", "image", MAX_IMAGE),
            "png", new AttachmentType("image/png", "image", MAX_IMAGE),
            "xlsx", new AttachmentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "document",
                    MAX_DOCUMENT),
            "docx", new AttachmentType("application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "document", MAX_DOCUMENT));

    /**
     * Envía un archivo desde la consola (decisión 392): una cotización en PDF, una foto o un Excel, con un texto
     * opcional. Como al responder, solo dentro de las 24 horas y la conversación queda con una persona. En el chat de
     * xaska.co todavía no: no hay dónde guardar el archivo para mostrárselo.
     */
    public Detail attach(UUID id, String originalName, byte[] content, String caption) {
        Conversation conversation = conversations.get(id);
        if (conversation.web()) {
            throw new BusinessRuleException("En el chat de xaska.co todavía no se pueden enviar archivos. Pídele su "
                    + "WhatsApp y envíaselo por ahí.");
        }
        conversations.requireWindow(conversation);
        String filename = fileName(originalName);
        String extension = filename.contains(".") ? filename.substring(filename.lastIndexOf('.') + 1).toLowerCase() : "";
        AttachmentType type = ATTACHMENTS.get(extension);
        if (type == null) {
            throw new BusinessRuleException("Solo se pueden enviar PDF, fotos (JPG o PNG), Excel (.xlsx) o Word (.docx).");
        }
        if (content == null || content.length == 0) {
            throw new BusinessRuleException("El archivo está vacío.");
        }
        if (content.length > type.maxBytes()) {
            throw new BusinessRuleException("El archivo pesa más de " + type.maxBytes() / (1024 * 1024)
                    + " MB, el máximo de WhatsApp para este tipo.");
        }
        if (!looksLike(extension, content)) {
            throw new BusinessRuleException("El archivo no es un " + extension.toUpperCase() + " válido.");
        }
        String text = caption == null || caption.isBlank() ? null : caption.strip();
        if (text != null && text.length() > MAX_CAPTION) {
            text = text.substring(0, MAX_CAPTION);
        }
        String waId;
        try {
            waId = client.sendMedia(conversation.target(), type.kind(), content, type.mime(), filename, text);
        } catch (WhatsAppClient.SendException ex) {
            throw new BusinessRuleException(ex.getMessage());
        }
        conversations.outbound(id, "HUMAN", "📎 " + filename + (text == null ? "" : "\n" + text), waId);
        if (conversation.status() != Status.HUMAN) {
            conversations.setStatus(id, Status.HUMAN);
        }
        return conversations.detail(id);
    }

    /** El nombre sin carpetas ni caracteres raros, como lo verá el cliente (máximo 120). */
    static String fileName(String original) {
        String name = original == null ? "" : original.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}\"<>|?*:]", "").strip();
        if (name.isEmpty()) {
            name = "archivo";
        }
        return name.length() > 120 ? name.substring(name.length() - 120) : name;
    }

    /** Los primeros bytes dicen qué es: así no se envía, por ejemplo, un .exe renombrado a .pdf. */
    static boolean looksLike(String extension, byte[] c) {
        return switch (extension) {
            case "pdf" -> starts(c, '%', 'P', 'D', 'F');
            case "png" -> starts(c, 0x89, 'P', 'N', 'G');
            case "jpg", "jpeg" -> starts(c, 0xFF, 0xD8, 0xFF);
            case "xlsx", "docx" -> starts(c, 'P', 'K', 3, 4);
            default -> false;
        };
    }

    private static boolean starts(byte[] c, int... prefix) {
        if (c.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if ((c[i] & 0xFF) != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    /** El texto de la plantilla de seguimiento tal como se aprobó en Meta; {{1}} nombre, {{2}} negocio (decisión 371). */
    public static final String FOLLOWUP_TEXT = "Hola {{1}}, soy Daniel de XASKA. Te escribo para saber cómo te va con "
            + "XASKA POS en {{2}}. ¿Tienes alguna duda o hay algo en lo que te podamos ayudar? Responde este mensaje y "
            + "te atiendo por aquí.";

    /**
     * Le escribe primero a un cliente desde el número de XASKA con la plantilla aprobada (decisión 371). La
     * conversación queda con una persona; cuando el cliente responde se sigue escribiendo desde la consola.
     */
    public Detail followUp(String rawPhone, String name, String business) {
        String phone = WhatsAppConversations.phone(rawPhone);
        if (phone == null) {
            throw new BusinessRuleException("Ese número no parece un celular válido.");
        }
        String who = firstName(name);
        String where = business == null || business.isBlank() ? "tu negocio" : business.strip();
        String waId;
        try {
            waId = client.sendTemplate(phone, properties.followup(), properties.language(), List.of(who, where));
        } catch (WhatsAppClient.SendException ex) {
            throw new BusinessRuleException(ex.getMessage());
        }
        Conversation conversation = conversations.followUp(phone, name, business);
        conversations.outbound(conversation.id(), "HUMAN",
                FOLLOWUP_TEXT.replace("{{1}}", who).replace("{{2}}", where), waId);
        return conversations.detail(conversation.id());
    }

    public java.util.Map<String, String> followUpTemplate() {
        return java.util.Map.of("name", properties.followup(), "language", properties.language(), "text", FOLLOWUP_TEXT);
    }

    /** "Carlos Rojas" → "Carlos"; sin nombre, "qué tal" (Meta no acepta variables vacías). */
    static String firstName(String name) {
        if (name == null || name.isBlank()) {
            return "qué tal";
        }
        String first = name.strip().split("\\s+")[0];
        return first.length() > 40 ? first.substring(0, 40) : first;
    }

    /** Cierra la conversación y le pide a la persona que califique (decisión 375). */
    public Detail close(UUID id) {
        Conversation conversation = conversations.get(id);
        if (conversation.status() != Status.CLOSED) {
            closing.close(conversation, "XASKA");
        }
        return conversations.detail(id);
    }

    public Detail setStatus(UUID id, Status status) {
        conversations.setStatus(id, status);
        return conversations.detail(id);
    }
}
