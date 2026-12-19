package com.poshibrido.organization.application;

import com.poshibrido.audit.application.AuditLogger;
import com.poshibrido.organization.domain.BusinessSetting;
import com.poshibrido.organization.domain.BusinessSetting.ValueType;
import com.poshibrido.organization.infrastructure.BusinessSettingRepository;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.shared.security.CurrentActor;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class BusinessSettingsService implements BusinessSettingsApi {

    static final String ALLOW_NEGATIVE_STOCK = "allow_negative_stock";
    static final String PRICES_INCLUDE_TAX = "prices_include_tax";
    static final String TIMEZONE = "timezone";
    static final String CURRENCY = "currency";
    static final String RECEIPT_FOOTER = "receipt_footer";
    /** Encabezado libre de los documentos (decisión 331): NIT, dirección, celular… un dato por renglón. */
    static final String RECEIPT_HEADER = "receipt_header";
    static final int MAX_HEADER_LINES = 8;
    static final String MAX_DISCOUNT_PERCENT = "max_discount_percent";
    static final String CASH_CLOSE_EMAIL = "cash_close_email";
    static final String QUOTE_VALIDITY_DAYS = "quote_validity_days";
    static final String QUOTE_TERMS = "quote_terms";
    static final String TIP_PERCENT = "tip_percent";
    static final int MAX_TIP_PERCENT = 20;
    static final String EXPIRY_ALERT_MONTHS = "expiry_alert_months";
    /** Mensaje del recordatorio de fiado por WhatsApp (decisión 344); vacío = el de siempre. */
    static final String CREDIT_REMINDER = "credit_reminder";
    static final int MAX_CREDIT_REMINDER = 500;
    /** Los costos se escriben con el IVA incluido (decisión 348). */
    static final String COSTS_INCLUDE_TAX = "costs_include_tax";
    /** Hora en que empieza el día del negocio (decisión 380): 0 = medianoche. */
    static final String DAY_START_HOUR = "day_start_hour";
    static final int MAX_DAY_START_HOUR = 11;
    /** Categorías de Vender con el botón "Todas las categorías" (true) o en una fila deslizable (decisión 402). */
    static final String CATEGORY_PANEL = "pos_category_panel";

    /** Monedas soportadas. En el MVP solo pesos colombianos. */
    private static final Set<String> CURRENCIES = Set.of("COP");

    private static final BusinessSettings DEFAULTS = new BusinessSettings(false, true, "America/Bogota", "COP",
            "Gracias por su compra", BigDecimal.ZERO.setScale(2), true, 15,
            "Precios sujetos a cambio después de la fecha de validez.", 10, 3, "", "", true, 0, true);

    private final BusinessSettingRepository repository;
    private final AuditLogger audit;

    @Override
    @Transactional(readOnly = true)
    public BusinessSettings current() {
        Map<String, String> values = repository.findAll().stream()
                .collect(Collectors.toMap(BusinessSetting::getKey, BusinessSetting::getValue));
        return new BusinessSettings(
                bool(values, ALLOW_NEGATIVE_STOCK, DEFAULTS.allowNegativeStock()),
                bool(values, PRICES_INCLUDE_TAX, DEFAULTS.pricesIncludeTax()),
                values.getOrDefault(TIMEZONE, DEFAULTS.timezone()),
                values.getOrDefault(CURRENCY, DEFAULTS.currency()),
                values.getOrDefault(RECEIPT_FOOTER, DEFAULTS.receiptFooter()),
                decimal(values, MAX_DISCOUNT_PERCENT, DEFAULTS.maxDiscountPercent()),
                bool(values, CASH_CLOSE_EMAIL, DEFAULTS.cashCloseEmail()),
                integer(values, QUOTE_VALIDITY_DAYS, DEFAULTS.quoteValidityDays()),
                values.getOrDefault(QUOTE_TERMS, DEFAULTS.quoteTerms()),
                integer(values, TIP_PERCENT, DEFAULTS.tipPercent()),
                integer(values, EXPIRY_ALERT_MONTHS, DEFAULTS.expiryAlertMonths()),
                values.getOrDefault(RECEIPT_HEADER, DEFAULTS.receiptHeader()),
                values.getOrDefault(CREDIT_REMINDER, DEFAULTS.creditReminder()),
                bool(values, COSTS_INCLUDE_TAX, DEFAULTS.costsIncludeTax()),
                integer(values, DAY_START_HOUR, DEFAULTS.dayStartHour()),
                bool(values, CATEGORY_PANEL, DEFAULTS.categoryPanel()));
    }

    @Transactional
    public BusinessSettings update(BusinessSettings requested) {
        validate(requested);
        BusinessSettings before = current();
        UUID actor = CurrentActor.userId().orElse(null);
        Map<String, BusinessSetting> rows = repository.findAll().stream()
                .collect(Collectors.toMap(BusinessSetting::getKey, Function.identity()));

        put(rows, ALLOW_NEGATIVE_STOCK, ValueType.BOOLEAN, Boolean.toString(requested.allowNegativeStock()), actor);
        put(rows, PRICES_INCLUDE_TAX, ValueType.BOOLEAN, Boolean.toString(requested.pricesIncludeTax()), actor);
        put(rows, TIMEZONE, ValueType.STRING, requested.timezone(), actor);
        put(rows, CURRENCY, ValueType.STRING, requested.currency(), actor);
        put(rows, RECEIPT_HEADER, ValueType.STRING, cleanHeader(requested.receiptHeader()), actor);
        put(rows, RECEIPT_FOOTER, ValueType.STRING, requested.receiptFooter() == null ? "" : requested.receiptFooter().trim(), actor);
        put(rows, MAX_DISCOUNT_PERCENT, ValueType.DECIMAL,
                requested.maxDiscountPercent().setScale(2, RoundingMode.HALF_UP).toPlainString(), actor);
        put(rows, CASH_CLOSE_EMAIL, ValueType.BOOLEAN, Boolean.toString(requested.cashCloseEmail()), actor);
        put(rows, QUOTE_VALIDITY_DAYS, ValueType.INTEGER, Integer.toString(requested.quoteValidityDays()), actor);
        put(rows, QUOTE_TERMS, ValueType.STRING, requested.quoteTerms() == null ? "" : requested.quoteTerms().trim(),
                actor);
        put(rows, TIP_PERCENT, ValueType.INTEGER, Integer.toString(requested.tipPercent()), actor);
        put(rows, EXPIRY_ALERT_MONTHS, ValueType.INTEGER, Integer.toString(requested.expiryAlertMonths()), actor);
        put(rows, CREDIT_REMINDER, ValueType.STRING, cleanReminder(requested.creditReminder()), actor);
        put(rows, COSTS_INCLUDE_TAX, ValueType.BOOLEAN, Boolean.toString(requested.costsIncludeTax()), actor);
        put(rows, DAY_START_HOUR, ValueType.INTEGER, Integer.toString(requested.dayStartHour()), actor);
        put(rows, CATEGORY_PANEL, ValueType.BOOLEAN, Boolean.toString(requested.categoryPanel()), actor);

        BusinessSettings after = current();
        audit.log("SETTINGS_UPDATED", "business_settings", null, asMap(before), asMap(after));
        return after;
    }

    private void put(Map<String, BusinessSetting> rows, String key, ValueType type, String value, UUID actor) {
        BusinessSetting row = rows.get(key);
        if (row == null) {
            repository.save(BusinessSetting.of(key, type, value, actor));
        } else if (!row.getValue().equals(value)) {
            row.change(value, actor);
        }
    }

    private static void validate(BusinessSettings s) {
        try {
            ZoneId.of(s.timezone());
        } catch (DateTimeException | NullPointerException ex) {
            throw new BusinessRuleException("Zona horaria no válida: " + s.timezone());
        }
        // Solo zonas con nombre (America/Bogota): los desplazamientos fijos (-05:00) los interpreta distinto
        // PostgreSQL en AT TIME ZONE y los reportes agruparían mal por día y hora.
        if (!ZoneId.getAvailableZoneIds().contains(s.timezone())) {
            throw new BusinessRuleException("Usa una zona horaria con nombre, por ejemplo America/Bogota.");
        }
        if (!CURRENCIES.contains(s.currency())) {
            throw new BusinessRuleException("Moneda no soportada. Por ahora solo se admite COP.");
        }
        BigDecimal max = s.maxDiscountPercent();
        if (max == null || max.signum() < 0 || max.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new BusinessRuleException("El descuento máximo debe estar entre 0 y 100 %.");
        }
        if (s.quoteValidityDays() < 1 || s.quoteValidityDays() > 365) {
            throw new BusinessRuleException("La vigencia de las cotizaciones debe estar entre 1 y 365 días.");
        }
        if (s.tipPercent() < 0 || s.tipPercent() > MAX_TIP_PERCENT) {
            throw new BusinessRuleException("La propina sugerida va de 0 a " + MAX_TIP_PERCENT + " %.");
        }
        if (s.dayStartHour() < 0 || s.dayStartHour() > MAX_DAY_START_HOUR) {
            throw new BusinessRuleException("El día del negocio puede empezar entre la medianoche y las 11:00 a. m.");
        }
        if (s.expiryAlertMonths() < 1 || s.expiryAlertMonths() > 12) {
            throw new BusinessRuleException("El aviso de vencimiento va de 1 a 12 meses.");
        }
        String header = cleanHeader(s.receiptHeader());
        if (header.length() > 500) {
            throw new BusinessRuleException("El encabezado de los documentos supera 500 caracteres.");
        }
        if (header.lines().count() > MAX_HEADER_LINES) {
            throw new BusinessRuleException("El encabezado de los documentos admite hasta " + MAX_HEADER_LINES + " renglones.");
        }
        if (cleanReminder(s.creditReminder()).length() > MAX_CREDIT_REMINDER) {
            throw new BusinessRuleException("El recordatorio de fiado supera " + MAX_CREDIT_REMINDER + " caracteres.");
        }
        if (s.quoteTerms() != null && s.quoteTerms().length() > 1000) {
            throw new BusinessRuleException("Las condiciones de las cotizaciones superan 1.000 caracteres.");
        }
    }

    /** Quita espacios de cada renglón y los renglones vacíos; null queda en "". */
    static String cleanHeader(String header) {
        if (header == null) {
            return "";
        }
        return header.lines().map(String::strip).filter(l -> !l.isEmpty())
                .collect(Collectors.joining("\n"));
    }

    /** Sin espacios al inicio ni al final; null queda en "" (el mensaje de siempre). */
    static String cleanReminder(String reminder) {
        return reminder == null ? "" : reminder.strip();
    }

    private static boolean bool(Map<String, String> values, String key, boolean fallback) {
        String value = values.get(key);
        return value == null ? fallback : Boolean.parseBoolean(value);
    }

    private static int integer(Map<String, String> values, String key, int fallback) {
        String value = values.get(key);
        try {
            return value == null ? fallback : Integer.parseInt(value.trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static BigDecimal decimal(Map<String, String> values, String key, BigDecimal fallback) {
        String value = values.get(key);
        try {
            return value == null ? fallback : new BigDecimal(value).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static Map<String, Object> asMap(BusinessSettings s) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put(ALLOW_NEGATIVE_STOCK, s.allowNegativeStock());
        map.put(PRICES_INCLUDE_TAX, s.pricesIncludeTax());
        map.put(TIMEZONE, s.timezone());
        map.put(CURRENCY, s.currency());
        map.put(RECEIPT_HEADER, s.receiptHeader());
        map.put(RECEIPT_FOOTER, s.receiptFooter());
        map.put(MAX_DISCOUNT_PERCENT, s.maxDiscountPercent());
        map.put(CASH_CLOSE_EMAIL, s.cashCloseEmail());
        map.put(QUOTE_VALIDITY_DAYS, s.quoteValidityDays());
        map.put(QUOTE_TERMS, s.quoteTerms());
        map.put(TIP_PERCENT, s.tipPercent());
        map.put(EXPIRY_ALERT_MONTHS, s.expiryAlertMonths());
        map.put(CREDIT_REMINDER, s.creditReminder());
        map.put(COSTS_INCLUDE_TAX, s.costsIncludeTax());
        map.put(DAY_START_HOUR, s.dayStartHour());
        map.put(CATEGORY_PANEL, s.categoryPanel());
        return map;
    }
}
