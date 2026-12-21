package com.poshibrido.purchasing.application;

import com.poshibrido.purchasing.application.DianInvoiceParser.ParsedLine;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** Cuántas unidades trae el empaque de una línea de factura (decisión 403). */
class PackSizeTest {

    @Test
    void readsHowManyUnitsThePackageBrings() {
        assertThat(PackSize.fromText("GASEOSA 400ML PACA X12")).isEqualTo(12);
        assertThat(PackSize.fromText("Cerveza lata x 24 und")).isEqualTo(24);
        assertThat(PackSize.fromText("CJ 24 UND GALLETA")).isEqualTo(24);
        assertThat(PackSize.fromText("DISPLAY X6UN CHICLE")).isEqualTo(6);
        assertThat(PackSize.fromText("ARROZ X 500 G PACA X25")).isEqualTo(25);
    }

    @Test
    void ignoresMeasuresOfEachUnit() {
        assertThat(PackSize.fromText("ARROZ X 500 G")).isNull();
        assertThat(PackSize.fromText("ACEITE X 1.5 L")).isNull();
        assertThat(PackSize.fromText("JABON X500GR")).isNull();
        assertThat(PackSize.fromText("LECHE X 1100 ML")).isNull();
        assertThat(PackSize.fromText("PRODUCTO X1")).isNull();
        assertThat(PackSize.fromText(null)).isNull();
    }

    @Test
    void onlyForPackagesUnlessAskaReadIt() {
        ParsedLine unit = line("GASEOSA X12", "UND", false, null);
        assertThat(PackSize.of(unit)).isNull();
        assertThat(PackSize.of(line("GASEOSA X12", "PK", true, null))).isEqualTo(12);
        assertThat(PackSize.of(line("HUEVOS", "DZN", true, null))).isEqualTo(12);
        assertThat(PackSize.of(line("GASEOSA", "UND", false, 6))).isEqualTo(6);
    }

    private static ParsedLine line(String description, String unit, boolean pack, Integer read) {
        return new ParsedLine(1, description, null, null, unit, pack, BigDecimal.ONE, BigDecimal.TEN, BigDecimal.ZERO,
                BigDecimal.ZERO, null, null, null, null, read);
    }
}
