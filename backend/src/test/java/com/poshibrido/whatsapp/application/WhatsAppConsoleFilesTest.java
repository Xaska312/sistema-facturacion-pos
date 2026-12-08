package com.poshibrido.whatsapp.application;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/** Nombre y contenido de los archivos que se envían desde la consola (decisión 392). */
class WhatsAppConsoleFilesTest {

    @Test
    void cleansTheFileName() {
        assertThat(WhatsAppConsole.fileName("C:\\fakepath\\Cotización EQ-005.pdf")).isEqualTo("Cotización EQ-005.pdf");
        assertThat(WhatsAppConsole.fileName("a/b/\"raro\"?.pdf")).isEqualTo("raro.pdf");
        assertThat(WhatsAppConsole.fileName(null)).isEqualTo("archivo");
        assertThat(WhatsAppConsole.fileName("x".repeat(200) + ".pdf")).hasSize(120).endsWith(".pdf");
    }

    @Test
    void checksTheFirstBytes() {
        assertThat(WhatsAppConsole.looksLike("pdf", "%PDF-1.7".getBytes(StandardCharsets.US_ASCII))).isTrue();
        assertThat(WhatsAppConsole.looksLike("pdf", new byte[] {'M', 'Z'})).isFalse();
        assertThat(WhatsAppConsole.looksLike("png", new byte[] {(byte) 0x89, 'P', 'N', 'G', 13})).isTrue();
        assertThat(WhatsAppConsole.looksLike("jpg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0})).isTrue();
        assertThat(WhatsAppConsole.looksLike("xlsx", new byte[] {'P', 'K', 3, 4, 0})).isTrue();
        assertThat(WhatsAppConsole.looksLike("docx", new byte[] {'P', 'K'})).isFalse();
    }
}
