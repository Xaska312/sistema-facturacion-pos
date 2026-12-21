package com.poshibrido.purchasing.application;

import com.poshibrido.purchasing.application.DianInvoiceParser.ParsedLine;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cuántas unidades trae el empaque de una línea de factura (decisión 403): "GASEOSA 400ML PACA X12", "CJ 24 UND",
 * "DISPLAY X 6 UNID". Lo lee Aska; si no lo trae y la línea viene por caja o paquete, se busca en la descripción. Las
 * medidas (X 500 G, X 1.5 L) no cuentan: eso es el contenido de cada unidad, no cuántas trae.
 */
final class PackSize {

    static final int MAX = 10_000;

    /** "X12", "X 24 UND", "X6UN" (no seguido de una medida como G, ML, L, KG, MG, CC, OZ, CM o M). */
    private static final Pattern TIMES = Pattern.compile(
            "(?<![A-Z0-9])X\\s?(\\d{1,4})(?!\\d)(?!\\s?(?:[.,]\\d|G\\b|GR|GRS|ML|L\\b|LT|LTS|KG|KL|MG|CC|OZ|CM|MM|M\\b|MTS?\\b|LB|LIBRA))");
    /** "24 UND", "12 UNIDADES", "6 UNID" al final de una caja o paquete. */
    private static final Pattern UNITS = Pattern.compile("(?<![A-Z0-9.,])(\\d{1,4})\\s?(?:UND|UNDS|UNID|UNIDADES|UNDADES|UN|U)\\b");

    private PackSize() {
    }

    static Integer of(ParsedLine line) {
        if (line.unitsPerPackage() != null) {
            return line.unitsPerPackage();
        }
        if (!line.packageUnit()) {
            return null;
        }
        Integer read = fromText(line.description());
        if (read == null && line.unitCode() != null && line.unitCode().matches("DZN|DOC|DOCENA")) {
            return 12;
        }
        return read;
    }

    static Integer fromText(String description) {
        if (description == null) {
            return null;
        }
        String text = description.toUpperCase(Locale.ROOT);
        Integer last = null;
        Matcher m = TIMES.matcher(text);
        while (m.find()) {
            last = valid(Integer.parseInt(m.group(1)));
        }
        if (last != null) {
            return last;
        }
        Matcher u = UNITS.matcher(text);
        while (u.find()) {
            last = valid(Integer.parseInt(u.group(1)));
        }
        return last;
    }

    static Integer valid(BigDecimal value) {
        return value == null ? null : valid(value.intValue());
    }

    static Integer valid(int value) {
        return value > 1 && value <= MAX ? value : null;
    }
}
