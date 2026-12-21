package com.poshibrido.sales.application;

import com.poshibrido.sales.domain.SaleStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Vistas de ventas para la API. */
public final class SaleViews {

    private SaleViews() {
    }

    public record SaleRow(UUID id, String documentNumber, long number, SaleStatus status, Instant createdAt,
                          UUID branchId, String branchName, UUID cashRegisterId, String registerCode,
                          String customerName, String customerDocument, BigDecimal total, int itemCount,
                          UUID createdBy, String createdByName) {
    }

    public record ItemView(int lineNo, UUID productId, String sku, String name, UUID unitId, String unitCode,
                           BigDecimal quantity, BigDecimal unitPrice, BigDecimal grossAmount,
                           BigDecimal discountPercent, BigDecimal discountAmount, String taxType, BigDecimal taxRate,
                           BigDecimal taxableBase, BigDecimal taxAmount, BigDecimal total, String note,
                           List<ModifierView> modifiers) {
    }

    /** Adición de la línea (Fase 12b-1): su precio ya va dentro del precio unitario de la línea. */
    public record ModifierView(String groupName, String optionName, int quantity, BigDecimal unitPrice) {
    }

    /** Propina voluntaria de la venta (Fase 12b-5): aparte del total. */
    public record TipView(BigDecimal amount, String methodName, boolean voided) {
    }

    public record PaymentView(int lineNo, UUID paymentMethodId, String methodCode, String methodName,
                              BigDecimal amount, BigDecimal tendered, String reference) {
    }

    public record TaxView(UUID taxId, String taxType, BigDecimal taxRate, BigDecimal taxableBase,
                          BigDecimal taxAmount) {
    }

    /**
     * Encabezado del tiquete. {@code header}: el texto libre del negocio (NIT, dirección, celular…, decisión 331);
     * si no está vacío reemplaza la dirección y el teléfono de la sede.
     */
    public record ReceiptHeader(String businessName, String branchName, String branchAddress, String branchPhone,
                                String registerCode, String registerName, String footer, String timezone,
                                String header) {
    }

    public record SaleView(UUID id, String documentNumber, String prefix, long number, SaleStatus status,
                           Instant createdAt, UUID branchId, UUID cashRegisterId, UUID cashSessionId,
                           UUID customerId, String customerDocumentType, String customerDocumentNumber,
                           Integer customerVerificationDigit, String customerName, boolean pricesIncludeTax,
                           BigDecimal grossTotal, BigDecimal discountTotal, BigDecimal subtotal, BigDecimal taxTotal,
                           BigDecimal total, BigDecimal paidTotal, BigDecimal changeAmount, String notes,
                           UUID createdBy, String createdByName, Instant voidedAt, UUID voidedBy,
                           String voidedByName, String voidReason, List<ItemView> items, List<PaymentView> payments,
                           List<TaxView> taxes, ReceiptHeader receipt, TipView tip, String splitLabel,
                           List<SaleView> together, String offlineNumber) {
    }

    /** Lo que la pantalla de venta necesita del negocio (sin requerir permisos de configuración). */
    public record PosConfig(boolean pricesIncludeTax, BigDecimal maxDiscountPercent, boolean allowNegativeStock,
                            String currency, String receiptFooter, String businessName, UUID finalConsumerId,
                            int tipPercent, String receiptHeader, boolean categoryPanel) {
    }
}
