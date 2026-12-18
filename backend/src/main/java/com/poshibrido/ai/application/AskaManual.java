package com.poshibrido.ai.application;

import tools.jackson.core.type.TypeReference;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * El manual de uso para Aska (decisión 357): las secciones de {@code frontend/src/app/features/manual/manual-content.ts}
 * exportadas a {@code aska/manual.json} con {@code npm run export:manual} (CI revisa que esté al día). Busca por
 * palabras, sin tildes ni mayúsculas, y devuelve hasta 3 secciones que más coinciden (decisión 397: pesa las palabras
 * raras, compara desde el comienzo de cada palabra y entiende sinónimos).
 */
@Component
public class AskaManual {

    static final String BASE_URL = "https://app.xaska.co/manual#";

    /** Una sección del manual, como la exporta el frontend. */
    public record Section(String id, String chapter, String title, String summary, List<String> steps,
                          List<String> tips, String who) {
    }

    private static final Set<String> STOP = Set.of("como", "hago", "hacer", "para", "que", "una", "uno", "unos",
            "unas", "los", "las", "del", "con", "por", "puedo", "quiero", "donde", "cual", "esta", "este", "mis", "mi",
            "tu", "se", "el", "la", "lo", "de", "en", "y", "o", "a", "al", "un", "es", "me", "le", "xaska", "sale",
            "salen", "tengo", "tiene", "hay", "cuando", "porque", "pero", "mas", "muy", "ya", "mes", "sus", "nos");

    /**
     * Palabras con que la gente pregunta y que el manual dice de otra forma ("devolución" es anular la venta, "dividir la
     * cuenta" es cobrar en partes iguales). Se buscan las dos.
     */
    static final Map<String, String> SYNONYMS = Map.ofEntries(
            Map.entry("domicilio", "domicilio llevar"), Map.entry("domicilios", "domicilio llevar"),
            Map.entry("dividir", "partes iguales cobrar"), Map.entry("separar", "partes iguales cobrar"),
            Map.entry("devolucion", "devolucion anular"), Map.entry("devoluciones", "devolucion anular"),
            Map.entry("devolver", "devolucion anular"), Map.entry("reembolso", "devolucion anular"),
            Map.entry("borrar", "anular quitar"), Map.entry("eliminar", "anular quitar eliminar"),
            Map.entry("factura", "factura tiquete"), Map.entry("facturar", "factura tiquete"),
            Map.entry("recibo", "tiquete"), Map.entry("comprobante", "tiquete"),
            Map.entry("logo", "logo marca"), Map.entry("empleado", "invitar usuario"),
            Map.entry("empleados", "invitar usuario"), Map.entry("trabajador", "invitar usuario"),
            Map.entry("clave", "contrasena"), Map.entry("cuadre", "arqueo cerrar"), Map.entry("cuadrar", "arqueo cerrar"),
            Map.entry("cierre", "cerrar arqueo"), Map.entry("cierro", "cerrar arqueo"), Map.entry("abro", "abrir"),
            Map.entry("vendo", "vender venta"), Map.entry("vender", "vender venta"), Map.entry("credito", "fiado"), Map.entry("fiar", "fiado"),
            Map.entry("inventario", "inventario existencias kardex"), Map.entry("mercancia", "mercancia compra"));

    /** Una sección con sus palabras: las del título (y el id) pesan más que las del resto. */
    private record Doc(Section section, Set<String> title, Set<String> body) {
    }

    private final List<Doc> docs;

    public AskaManual() {
        this(load());
    }

    AskaManual(List<Section> sections) {
        List<Doc> list = new ArrayList<>();
        for (Section s : sections) {
            list.add(new Doc(s, tokens(s.id().replace('-', ' ') + " " + s.title()),
                    tokens(s.chapter() + " " + s.summary() + " " + String.join(" ", nonNull(s.steps())) + " "
                            + String.join(" ", nonNull(s.tips())))));
        }
        this.docs = List.copyOf(list);
    }

    private static List<Section> load() {
        ClassPathResource resource = new ClassPathResource("aska/manual.json");
        if (!resource.exists()) {
            return List.of();
        }
        try (InputStream in = resource.getInputStream()) {
            return AnthropicMessages.JSON.readValue(in, new TypeReference<List<Section>>() { });
        } catch (IOException ex) {
            throw new UncheckedIOException("No se pudo leer aska/manual.json", ex);
        }
    }

    public int size() {
        return docs.size();
    }

    /**
     * Las secciones que mejor responden a lo que la persona quiere hacer. Cada palabra cuenta según lo rara que es en el
     * manual ("logo" pesa más que "producto") y se compara con el comienzo de las palabras, no con cualquier pedazo
     * ("logo" no encuentra "catálogo"). Solo vuelven las que quedan cerca de la mejor.
     */
    public Object search(String query) {
        if (query == null || query.isBlank()) {
            throw new IllegalArgumentException("Falta qué buscar en el manual.");
        }
        List<List<String>> groups = groups(query);
        if (groups.isEmpty() || docs.isEmpty()) {
            return "El manual no tiene nada sobre \"" + query + "\".";
        }
        Map<String, Double> weight = new LinkedHashMap<>();
        for (List<String> group : groups) {
            for (String w : group) {
                long df = docs.stream().filter(d -> has(d.title(), w) || has(d.body(), w)).count();
                weight.put(w, df == 0 ? 0 : Math.log(1 + (double) docs.size() / df));
            }
        }
        record Scored(Section section, double score) {
        }
        List<Scored> scored = new ArrayList<>();
        for (Doc d : docs) {
            double score = 0;
            for (List<String> group : groups) {
                // Cada palabra cuenta una vez, con su mejor variante ("agrego" o "agregar"; "logo" o "marca").
                double best = 0;
                for (String w : group) {
                    int hits = (has(d.title(), w) ? 3 : 0) + (has(d.body(), w) ? 1 : 0);
                    best = Math.max(best, hits * weight.get(w));
                }
                score += best;
            }
            if (score > 0) {
                scored.add(new Scored(d.section(), score));
            }
        }
        if (scored.isEmpty()) {
            return "El manual no tiene nada sobre \"" + query + "\". No inventes pasos: dile a la persona que lo "
                    + "busque en https://app.xaska.co/manual o que escriba a soporte.";
        }
        scored.sort(Comparator.comparingDouble(Scored::score).reversed());
        double best = scored.getFirst().score();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Scored sc : scored) {
            if (out.size() == 3 || sc.score() < best / 2) {
                break;
            }
            Section s = sc.section();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("capitulo", s.chapter());
            m.put("titulo", s.title());
            m.put("resumen", s.summary());
            m.put("pasos", nonNull(s.steps()));
            m.put("consejos", nonNull(s.tips()));
            if (s.who() != null) {
                m.put("quienPuede", s.who());
            }
            m.put("enlace", BASE_URL + s.id());
            out.add(m);
        }
        return out;
    }

    /** Lo buscado, en raíces sencillas: sin tildes ni palabras de relleno, con los sinónimos del manual. */
    static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        for (List<String> group : groups(text)) {
            for (String stem : group) {
                if (!out.contains(stem)) {
                    out.add(stem);
                }
            }
        }
        return out;
    }

    /** Una lista por palabra buscada, con sus variantes y sinónimos ya en raíz. */
    static List<List<String>> groups(String text) {
        List<List<String>> out = new ArrayList<>();
        for (String w : normalize(text).split("[^a-z0-9]+")) {
            if (w.length() < 3 || STOP.contains(w)) {
                continue;
            }
            List<String> variants = new ArrayList<>();
            variants.add(w);
            if (w.endsWith("o") && w.length() >= 4) {
                // "creo", "agrego", "anulo": la persona habla en primera persona y el manual dice "crear", "agregar".
                variants.add(w.substring(0, w.length() - 1) + "ar");
            }
            String synonyms = SYNONYMS.get(w);
            if (synonyms != null) {
                variants.addAll(List.of(synonyms.split(" ")));
            }
            List<String> group = new ArrayList<>();
            for (String v : variants) {
                String stem = stem(v);
                if (!group.contains(stem)) {
                    group.add(stem);
                }
            }
            out.add(group);
        }
        return out;
    }

    /** Raíz sencilla: "anular", "anulo" y "anulación" empiezan por "anul"; "devolución" y "devolver", por "devol". */
    static String stem(String word) {
        return word.length() >= 5 ? word.substring(0, Math.min(5, Math.max(4, word.length() - 2))) : word;
    }

    private static Set<String> tokens(String text) {
        Set<String> out = new HashSet<>();
        for (String w : normalize(text).split("[^a-z0-9]+")) {
            if (!w.isEmpty()) {
                out.add(w);
            }
        }
        return out;
    }

    private static boolean has(Set<String> tokens, String stem) {
        for (String t : tokens) {
            if (t.startsWith(stem)) {
                return true;
            }
        }
        return false;
    }

    static String normalize(String text) {
        if (text == null) {
            return "";
        }
        String n = Normalizer.normalize(text.toLowerCase(java.util.Locale.ROOT), Normalizer.Form.NFD);
        return n.replaceAll("\\p{M}", "");
    }

    private static List<String> nonNull(List<String> list) {
        return list == null ? List.of() : list;
    }
}
