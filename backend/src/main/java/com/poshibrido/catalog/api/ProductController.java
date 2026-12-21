package com.poshibrido.catalog.api;

import com.poshibrido.catalog.application.PricingApi.ResolvedPrice;
import com.poshibrido.catalog.application.ProductCommand;
import com.poshibrido.catalog.application.CostReviewService;
import com.poshibrido.catalog.application.PriceBookService;
import com.poshibrido.catalog.application.ProductExportService;
import com.poshibrido.catalog.application.ProductImportService;
import com.poshibrido.catalog.application.ProductLookupService;
import com.poshibrido.catalog.application.ProductService;
import com.poshibrido.catalog.application.ProductView;
import com.poshibrido.catalog.domain.TaxType;
import com.poshibrido.shared.api.PageRequests;
import com.poshibrido.shared.api.PageResponse;
import com.poshibrido.shared.error.BusinessRuleException;
import com.poshibrido.shared.csv.ExportGate;
import com.poshibrido.shared.xlsx.XlsxReader;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class ProductController {

    private static final Set<String> SORTABLE = Set.of("name", "sku", "salePrice", "createdAt");
    private static final long MAX_IMPORT_BYTES = 5L * 1024 * 1024;

    private final ProductService products;
    private final ProductLookupService lookup;
    private final com.poshibrido.catalog.application.BranchSaleCategories branchSales;
    private final ProductImportService importer;
    private final ProductExportService exporter;
    private final PriceBookService priceBook;
    private final ExportGate exportGate;
    private final CostReviewService costReview;

    public record CostFixRequest(@NotNull @Size(min = 1, max = 500) Set<UUID> productIds) {
    }

    public record ConversionRequest(@NotNull UUID unitId,
                                    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 10, fraction = 4) BigDecimal factor,
                                    @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal salePrice) {
    }

    /** Presentación nueva desde Recibir mercancía (decisión 403): el precio es el de la unidad por el factor. */
    public record PresentationRequest(@NotNull UUID unitId,
                                      @NotNull @DecimalMin(value = "1", inclusive = false) @Digits(integer = 10, fraction = 4) BigDecimal factor) {
    }

    public record BarcodeRequest(@NotBlank @Size(max = 48) String barcode, UUID unitId, Boolean internal) {
    }

    public record ListPriceRequest(@NotNull UUID priceListId, UUID unitId,
                                   @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal price) {
    }

    public record ProductRequest(
            @NotBlank @Size(max = 40) String sku,
            @NotBlank @Size(max = 200) String name,
            @Size(max = 500) String description,
            UUID categoryId,
            @NotNull UUID baseUnitId,
            @NotNull UUID taxId,
            @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal cost,
            @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal salePrice,
            Boolean trackInventory,
            /** Precio libre (decisión 253): se pide el precio al vender. Nulo = no. */
            Boolean openPrice,
            @Size(max = 20) List<@Valid ConversionRequest> conversions,
            @Size(max = 50) List<@Valid BarcodeRequest> barcodes,
            @Size(max = 200) List<@Valid ListPriceRequest> listPrices) {

        ProductCommand toCommand() {
            return new ProductCommand(sku, name, description, categoryId, baseUnitId, taxId, cost, salePrice,
                    trackInventory == null || trackInventory, Boolean.TRUE.equals(openPrice),
                    conversions == null ? List.of() : conversions.stream()
                            .map(c -> new ProductCommand.Conversion(c.unitId(), c.factor(), c.salePrice())).toList(),
                    barcodes == null ? List.of() : barcodes.stream()
                            .map(b -> new ProductCommand.Barcode(b.barcode(), b.unitId(), Boolean.TRUE.equals(b.internal()))).toList(),
                    listPrices == null ? List.of() : listPrices.stream()
                            .map(p -> new ProductCommand.ListPrice(p.priceListId(), p.unitId(), p.price())).toList());
        }
    }

    @GetMapping("/api/v1/products")
    @PreAuthorize("hasAuthority('products:read')")
    public PageResponse<ProductView> search(@RequestParam(required = false) String search,
                                            @RequestParam(required = false) UUID categoryId,
                                            @RequestParam(defaultValue = "false") boolean includeInactive,
                                            @RequestParam(defaultValue = "true") boolean includeVariants,
                                            @RequestParam(required = false) UUID branchId,
                                            @RequestParam(defaultValue = "0") int page,
                                            @RequestParam(defaultValue = "20") int size,
                                            @RequestParam(required = false) String sort) {
        // branchId: Vender pide solo lo que vende su sucursal (decisión 378).
        return PageResponse.of(products.search(search, categoryId, branchSales.allowed(branchId).orElse(null),
                includeInactive, includeVariants,
                PageRequests.of(page, size, sort, SORTABLE, Sort.by("name"))), v -> v);
    }

    /**
     * Lista de precios para imprimir (decisión 383): productos activos por categoría, con presentaciones y,
     * opcionalmente, el precio de otra lista. Sin costos. Con branchId, solo lo que vende esa sede.
     */
    @GetMapping("/api/v1/products/price-book")
    @PreAuthorize("hasAuthority('products:read')")
    public PriceBookService.PriceBook priceBook(@RequestParam(required = false) UUID priceListId,
                                                @RequestParam(required = false) UUID branchId) {
        return priceBook.priceBook(priceListId, branchId);
    }

    /** Busca por código de barras o SKU y devuelve unidad y precio vigente (lector de la pantalla de venta). */
    @GetMapping("/api/v1/products/lookup")
    @PreAuthorize("hasAuthority('products:read')")
    public LookupView lookup(@RequestParam String code, @RequestParam(required = false) UUID priceListId,
                             @RequestParam(required = false) UUID branchId) {
        ProductLookupService.Scanned scanned = lookup.scan(code, priceListId);
        branchSales.requireSells(branchId, scanned.price().productId());
        return LookupView.of(scanned.price(), scanned.scaleQuantity(), scanned.scaleAmount());
    }

    /** Lo que ve el lector: el precio resuelto y, con una etiqueta de báscula, el peso o el valor (fase 8e). */
    public record LookupView(UUID productId, String sku, String name, UUID unitId, String unitCode, BigDecimal factor,
                             BigDecimal price, UUID priceListId, boolean fromList, UUID taxId, TaxType taxType,
                             BigDecimal taxRate, boolean trackInventory, boolean openPrice, BigDecimal scaleQuantity,
                             BigDecimal scaleAmount) {

        static LookupView of(ResolvedPrice p, BigDecimal scaleQuantity, BigDecimal scaleAmount) {
            return new LookupView(p.productId(), p.sku(), p.name(), p.unitId(), p.unitCode(), p.factor(), p.price(),
                    p.priceListId(), p.fromList(), p.taxId(), p.taxType(), p.taxRate(), p.trackInventory(),
                    p.openPrice(), scaleQuantity, scaleAmount);
        }
    }

    @GetMapping("/api/v1/products/{id}")
    @PreAuthorize("hasAuthority('products:read')")
    public ProductView get(@PathVariable UUID id) {
        return products.get(id);
    }

    @PostMapping("/api/v1/products")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductView create(@Valid @RequestBody ProductRequest request) {
        return products.create(request.toCommand());
    }

    @PutMapping("/api/v1/products/{id}")
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductView update(@PathVariable UUID id, @Valid @RequestBody ProductRequest request) {
        return products.update(id, request.toCommand());
    }

    @PostMapping("/api/v1/products/{id}/presentations")
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductView addPresentation(@PathVariable UUID id, @Valid @RequestBody PresentationRequest request) {
        return products.addPresentation(id, request.unitId(), request.factor());
    }

    @PostMapping("/api/v1/products/{id}/activate")
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductView activate(@PathVariable UUID id) {
        return products.setActive(id, true);
    }

    @PostMapping("/api/v1/products/{id}/deactivate")
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductView deactivate(@PathVariable UUID id) {
        return products.setActive(id, false);
    }

    /** Decisión 314: oculto para siempre; el historial lo conserva. */
    @org.springframework.web.bind.annotation.DeleteMapping("/api/v1/products/{id}")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('products:manage')")
    public void delete(@PathVariable UUID id) {
        products.delete(id);
    }

    /** Siguiente código EAN-13 interno (prefijo 29) para asignar a un producto. */
    @PostMapping("/api/v1/barcodes/internal")
    @PreAuthorize("hasAuthority('products:manage')")
    public Map<String, String> internalBarcode() {
        return Map.of("barcode", products.nextInternalBarcode());
    }

    /** Carga masiva desde la plantilla de Excel (.xlsx) o un CSV (UTF-8, ';' o ','). Con dryRun=true solo valida. */
    @PostMapping("/api/v1/products/import")
    @PreAuthorize("hasAuthority('products:manage')")
    public ProductImportService.ImportReport importCsv(@RequestParam("file") MultipartFile file,
                                                      @RequestParam(defaultValue = "true") boolean dryRun)
            throws IOException {
        if (file.isEmpty()) {
            throw new BusinessRuleException("El archivo está vacío.");
        }
        if (file.getSize() > MAX_IMPORT_BYTES) {
            throw new BusinessRuleException("El archivo supera 5 MB.");
        }
        byte[] bytes = file.getBytes();
        // La plantilla de Excel (.xlsx) o un CSV: se reconoce por el contenido, no por el nombre.
        return XlsxReader.looksLikeXlsx(bytes) ? importer.importXlsx(bytes, dryRun)
                : importer.importCsv(decodeUtf8(bytes), dryRun);
    }

    /** Plantilla de Excel para llenar y volver a subir (con las unidades e impuestos del negocio). */
    @GetMapping("/api/v1/products/import/template")
    @PreAuthorize("hasAuthority('products:manage')")
    public ResponseEntity<byte[]> importTemplate() {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"plantilla-productos.xlsx\"")
                .contentType(MediaType.parseMediaType(
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(importer.templateXlsx());
    }

    /**
     * Todos los productos en el formato de la plantilla, con el precio de cada lista y la existencia por sede
     * (decisión 382): se corrige en Excel y se vuelve a subir en Importar.
     */
    @GetMapping("/api/v1/products/export")
    @PreAuthorize("hasAuthority('products:manage')")
    public ResponseEntity<byte[]> exportProducts() {
        ProductExportService.Export export = exportGate.run(exporter::exportXlsx);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"productos.xlsx\"")
                .contentType(MediaType.parseMediaType(
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(export.content());
    }

    private static String decodeUtf8(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException ex) {
            throw new BusinessRuleException(
                    "El archivo no está en UTF-8. En Excel usa 'Guardar como → CSV UTF-8 (delimitado por comas)'.");
        }
    }

    /** Productos con IVA y costo, para marcar los que se escribieron con IVA (decisión 349). */
    @GetMapping("/api/v1/products/cost-review")
    @PreAuthorize("hasAuthority('products:manage')")
    public List<CostReviewService.Row> costReview() {
        return costReview.review();
    }

    /** Le quita el IVA al costo de esos productos y al de sus ventas (decisión 349). */
    @PostMapping("/api/v1/products/cost-review/remove-tax")
    @PreAuthorize("hasAuthority('products:manage')")
    public CostReviewService.Fixed removeCostTax(@Valid @RequestBody CostFixRequest request) {
        return costReview.removeTax(request.productIds());
    }
}
