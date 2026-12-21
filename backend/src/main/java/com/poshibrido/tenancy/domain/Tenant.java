package com.poshibrido.tenancy.domain;

import com.poshibrido.shared.id.Ids;
import com.poshibrido.shared.persistence.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

@Getter
@Entity
@Table(name = "tenants", schema = "platform")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Tenant extends AuditableEntity {

    @Id
    private UUID id;

    @Column(nullable = false, updatable = false)
    private String slug;

    @Column(name = "schema_name", nullable = false, updatable = false)
    private String schemaName;

    @Column(name = "legal_name", nullable = false)
    private String legalName;

    @Column(name = "trade_name", nullable = false)
    private String tradeName;

    /** Último cambio de nombre o razón social hecho por el dueño (decisión 403); null si nunca los cambió. */
    @Column(name = "names_changed_at")
    private Instant namesChangedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "business_type", nullable = false)
    private BusinessType businessType;

    /** Módulos encendidos (Fase 12a, decisión 267). */
    @Convert(converter = BusinessModulesConverter.class)
    @Column(nullable = false)
    private Set<BusinessModule> modules = EnumSet.noneOf(BusinessModule.class);

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TenantStatus status;

    @Column(name = "owner_user_id", nullable = false, updatable = false)
    private UUID ownerUserId;

    @Column(name = "failure_reason")
    private String failureReason;

    @Column(name = "suspended_at")
    private Instant suspendedAt;

    @Column(name = "suspended_by")
    private UUID suspendedBy;

    @Column(name = "suspension_reason")
    private String suspensionReason;

    @Column(name = "closed_by_owner", nullable = false)
    private boolean closedByOwner;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    @Column(name = "deletion_reason")
    private String deletionReason;

    public static Tenant startProvisioning(String slug, String legalName, String tradeName,
                                           BusinessType businessType, UUID ownerUserId) {
        Tenant tenant = new Tenant();
        tenant.id = Ids.newId();
        tenant.slug = slug;
        tenant.schemaName = TenantSchemas.schemaForSlug(slug);
        tenant.legalName = legalName;
        tenant.tradeName = tradeName;
        tenant.businessType = businessType;
        tenant.modules = businessType.defaultModules();
        tenant.ownerUserId = ownerUserId;
        tenant.status = TenantStatus.PROVISIONING;
        return tenant;
    }

    /** Copia de los módulos encendidos (el conjunto del negocio no se modifica desde afuera). */
    public Set<BusinessModule> getModules() {
        return modules.isEmpty() ? EnumSet.noneOf(BusinessModule.class) : EnumSet.copyOf(modules);
    }

    /** Cambia el tipo y los módulos encendidos (Fase 12a). Nada se borra: un módulo apagado solo se oculta. */
    public void changeProfile(BusinessType type, Set<BusinessModule> enabled) {
        this.businessType = type;
        this.modules = enabled.isEmpty() ? EnumSet.noneOf(BusinessModule.class) : EnumSet.copyOf(enabled);
    }

    /** Cambia el nombre comercial y la razón social (decisión 403); el servicio revisa quién y cada cuánto. */
    public void rename(String legalName, String tradeName, Instant now) {
        this.legalName = legalName;
        this.tradeName = tradeName;
        this.namesChangedAt = now;
    }

    public boolean isOwnedBy(UUID userId) {
        return ownerUserId.equals(userId);
    }

    public void retryProvisioning() {
        this.status = TenantStatus.PROVISIONING;
        this.failureReason = null;
    }

    public void markActive() {
        this.status = TenantStatus.ACTIVE;
        this.failureReason = null;
    }

    /**
     * Suspende un negocio activo: lo hace el administrador de plataforma ({@code byOwner = false}) o lo cierra su
     * dueño ({@code byOwner = true}).
     */
    public void suspend(UUID by, String reason, Instant now, boolean byOwner) {
        if (status != TenantStatus.ACTIVE) {
            throw new IllegalStateException("Solo se suspende un negocio activo");
        }
        this.status = TenantStatus.SUSPENDED;
        this.suspendedAt = now;
        this.suspendedBy = by;
        this.closedByOwner = byOwner;
        this.suspensionReason = reason == null || reason.isBlank() ? null
                : reason.trim().substring(0, Math.min(reason.trim().length(), 300));
    }

    /** Eliminación definitiva (decisión 262): solo de un negocio suspendido o que no se pudo crear. */
    public void markDeleted(UUID by, String reason, Instant now) {
        if (status != TenantStatus.SUSPENDED && status != TenantStatus.FAILED) {
            throw new IllegalStateException("Solo se elimina un negocio suspendido o fallido");
        }
        this.status = TenantStatus.DELETED;
        this.suspendedAt = null;
        this.suspendedBy = null;
        this.suspensionReason = null;
        this.closedByOwner = false;
        this.deletedAt = now;
        this.deletedBy = by;
        this.deletionReason = reason.length() > 300 ? reason.substring(0, 300) : reason;
    }

    public void reactivate() {
        if (status != TenantStatus.SUSPENDED) {
            throw new IllegalStateException("Solo se reactiva un negocio suspendido");
        }
        this.status = TenantStatus.ACTIVE;
        this.suspendedAt = null;
        this.suspendedBy = null;
        this.suspensionReason = null;
        this.closedByOwner = false;
    }

    public void markFailed(String reason) {
        this.status = TenantStatus.FAILED;
        this.failureReason = reason == null ? null : reason.substring(0, Math.min(reason.length(), 500));
    }
}
