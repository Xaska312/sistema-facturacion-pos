package com.poshibrido.organization.api;

import com.poshibrido.organization.application.BusinessSettings;
import com.poshibrido.organization.application.BusinessSettingsService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/settings")
public class SettingsController {

    private final BusinessSettingsService service;

    public record SettingsRequest(
            @NotNull Boolean allowNegativeStock,
            @NotNull Boolean pricesIncludeTax,
            @NotBlank @Size(max = 60) String timezone,
            @NotBlank @Size(min = 3, max = 3) String currency,
            @Size(max = 500) String receiptFooter,
            /** Encabezado libre de los documentos (decisión 331). Sin dato se conserva el actual. */
            @Size(max = 600) String receiptHeader,
            @NotNull @DecimalMin("0") @DecimalMax("100") @Digits(integer = 3, fraction = 2) BigDecimal maxDiscountPercent,
            /** Resumen del cierre de caja al correo del dueño (decisión 253). Sin dato se conserva el actual. */
            Boolean cashCloseEmail,
            /** Vigencia y condiciones por defecto de las cotizaciones (decisión 260). Sin dato se conserva. */
            @Min(1) @Max(365) Integer quoteValidityDays,
            @Size(max = 1000) String quoteTerms,
            /** Propina sugerida al cobrar una mesa (Fase 12b-5), 0 a 20 %. Sin dato se conserva. */
            @Min(0) @Max(20) Integer tipPercent,
            /** Meses de aviso antes del vencimiento de un lote (Fase 13-3), 1 a 12. Sin dato se conserva. */
            @Min(1) @Max(12) Integer expiryAlertMonths,
            /** Recordatorio de fiado por WhatsApp (decisión 344); "" = el de siempre. Sin dato se conserva. */
            @Size(max = 600) String creditReminder,
            /** Los costos se escriben con IVA incluido (decisión 348). Sin dato se conserva. */
            Boolean costsIncludeTax,
            /** Hora en que empieza el día del negocio (decisión 380), 0 a 11. Sin dato se conserva. */
            @Min(0) @Max(11) Integer dayStartHour,
            /** Categorías de Vender con "Todas las categorías" o en fila (decisión 402). Sin dato se conserva. */
            Boolean categoryPanel) {
    }

    @GetMapping
    @PreAuthorize("hasAuthority('settings:read')")
    public BusinessSettings get() {
        return service.current();
    }

    @PutMapping
    @PreAuthorize("hasAuthority('settings:manage')")
    public BusinessSettings update(@Valid @RequestBody SettingsRequest request) {
        BusinessSettings current = service.current();
        boolean cashCloseEmail = request.cashCloseEmail() == null
                ? current.cashCloseEmail() : request.cashCloseEmail();
        int quoteValidityDays = request.quoteValidityDays() == null
                ? current.quoteValidityDays() : request.quoteValidityDays();
        String quoteTerms = request.quoteTerms() == null ? current.quoteTerms() : request.quoteTerms();
        int tipPercent = request.tipPercent() == null ? current.tipPercent() : request.tipPercent();
        int expiryAlertMonths = request.expiryAlertMonths() == null ? current.expiryAlertMonths()
                : request.expiryAlertMonths();
        String receiptHeader = request.receiptHeader() == null ? current.receiptHeader() : request.receiptHeader();
        String creditReminder = request.creditReminder() == null ? current.creditReminder() : request.creditReminder();
        boolean costsIncludeTax = request.costsIncludeTax() == null ? current.costsIncludeTax()
                : request.costsIncludeTax();
        return service.update(new BusinessSettings(request.allowNegativeStock(), request.pricesIncludeTax(),
                request.timezone().trim(), request.currency().trim(), request.receiptFooter(),
                request.maxDiscountPercent(), cashCloseEmail, quoteValidityDays, quoteTerms, tipPercent,
                expiryAlertMonths, receiptHeader, creditReminder, costsIncludeTax,
                request.dayStartHour() == null ? current.dayStartHour() : request.dayStartHour(),
                request.categoryPanel() == null ? current.categoryPanel() : request.categoryPanel()));
    }
}
