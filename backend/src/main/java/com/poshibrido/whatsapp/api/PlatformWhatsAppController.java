package com.poshibrido.whatsapp.api;

import com.poshibrido.shared.security.CurrentActor;
import com.poshibrido.whatsapp.application.WhatsAppAlerts;
import com.poshibrido.whatsapp.application.WhatsAppConsole;
import com.poshibrido.whatsapp.application.WhatsAppProperties;
import com.poshibrido.whatsapp.application.WhatsAppConversations;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Conversation;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Detail;
import com.poshibrido.whatsapp.application.WhatsAppConversations.Status;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

/** Conversaciones del agente de WhatsApp en la consola de plataforma (decisión 362). Solo administradores. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/platform/whatsapp")
public class PlatformWhatsAppController {

    private final WhatsAppConversations conversations;
    private final WhatsAppConsole console;
    private final WhatsAppAlerts alerts;
    private final WhatsAppProperties properties;

    /** Lo que eligió quien entra y con qué plantilla de Meta salen los avisos por WhatsApp (decisión 391). */
    public record AlertsView(WhatsAppAlerts.Prefs prefs, String template, boolean sends) {
    }

    public record AlertsRequest(@Size(max = 10) String events, boolean email, boolean whatsapp,
                                @Size(max = 30) String whatsappPhone, Integer quietFrom, Integer quietTo) {
    }

    @GetMapping("/alerts")
    public AlertsView alerts() {
        return new AlertsView(alerts.prefs(CurrentActor.requireUserId()), properties.alert(), properties.sends());
    }

    @PutMapping("/alerts")
    public AlertsView saveAlerts(@Valid @RequestBody AlertsRequest r) {
        WhatsAppAlerts.Prefs saved = alerts.save(CurrentActor.requireUserId(), new WhatsAppAlerts.Prefs(r.events(),
                r.email(), r.whatsapp(), r.whatsappPhone(), r.quietFrom(), r.quietTo()));
        return new AlertsView(saved, properties.alert(), properties.sends());
    }

    @PostMapping("/alerts/test")
    public WhatsAppAlerts.Sent testAlerts() {
        return alerts.test(CurrentActor.requireUserId());
    }

    public record ReplyRequest(@NotBlank @Size(max = 2000) String text) {
    }

    public record FollowUpRequest(@NotBlank @Size(max = 30) String phone, @Size(max = 120) String name,
                                  @Size(max = 160) String business) {
    }

    @GetMapping("/state")
    public WhatsAppConsole.State state() {
        return console.state();
    }

    @GetMapping("/conversations")
    public List<Conversation> list(@RequestParam(required = false) Status status) {
        return conversations.list(status);
    }

    @GetMapping("/conversations/{id}")
    public Detail detail(@PathVariable UUID id) {
        return conversations.detail(id);
    }

    @PostMapping("/conversations/{id}/reply")
    public Detail reply(@PathVariable UUID id, @Valid @RequestBody ReplyRequest request) {
        return console.reply(id, request.text());
    }

    /** Vuelve a dejar la conversación con el asistente. */
    /** Un archivo (PDF, foto, Excel o Word) con un texto opcional, dentro de las 24 horas (decisión 392). */
    @PostMapping(value = "/conversations/{id}/attachment", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Detail attach(@PathVariable UUID id, @RequestParam("file") MultipartFile file,
                         @RequestParam(required = false) String caption) throws java.io.IOException {
        return console.attach(id, file.getOriginalFilename(), file.getBytes(), caption);
    }

    @PostMapping("/conversations/{id}/bot")
    public Detail toBot(@PathVariable UUID id) {
        return console.setStatus(id, Status.BOT);
    }

    /** La toma una persona sin escribir todavía (el asistente deja de responder). */
    @PostMapping("/conversations/{id}/take")
    public Detail take(@PathVariable UUID id) {
        return console.setStatus(id, Status.HUMAN);
    }

    /** La cierra y, si todavía se le puede escribir, le pide calificar la atención (decisión 375). */
    @PostMapping("/conversations/{id}/close")
    public Detail close(@PathVariable UUID id) {
        return console.close(id);
    }

    /** XASKA le escribe primero a un cliente con la plantilla de seguimiento aprobada en Meta (decisión 371). */
    @PostMapping("/follow-up")
    public Detail followUp(@Valid @RequestBody FollowUpRequest request) {
        return console.followUp(request.phone(), request.name(), request.business());
    }

    /** Lo que dice la plantilla de seguimiento, para mostrarlo antes de enviarla. */
    @GetMapping("/follow-up/template")
    public java.util.Map<String, String> followUpTemplate() {
        return console.followUpTemplate();
    }
}
