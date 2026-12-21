package com.poshibrido.tenancy.domain;

import java.util.EnumSet;
import java.util.Set;

import static com.poshibrido.tenancy.domain.BusinessModule.CREDIT;
import static com.poshibrido.tenancy.domain.BusinessModule.KITCHEN;
import static com.poshibrido.tenancy.domain.BusinessModule.MEDICINES;
import static com.poshibrido.tenancy.domain.BusinessModule.MODIFIERS;
import static com.poshibrido.tenancy.domain.BusinessModule.ORDERS;
import static com.poshibrido.tenancy.domain.BusinessModule.QUOTES;
import static com.poshibrido.tenancy.domain.BusinessModule.ROUTES;
import static com.poshibrido.tenancy.domain.BusinessModule.SCALE;
import static com.poshibrido.tenancy.domain.BusinessModule.TABLES;
import static com.poshibrido.tenancy.domain.BusinessModule.VARIANTS;

/**
 * Tipo de negocio (Fase 12a, decisión 267): se elige al crear el negocio y el dueño lo cambia en Ajustes. Define los
 * módulos que trae por defecto; el dueño puede prender o apagar cada módulo aparte.
 */
public enum BusinessType {
    /** Comercio (tienda, papelería, ropa…): los módulos de siempre; Adiciones se prende en Ajustes (granizados). */
    RETAIL(true, EnumSet.of(CREDIT, ORDERS, QUOTES, VARIANTS, SCALE)),
    /**
     * Droguería y farmacia (Fase 13): medicamentos, compras, lotes, dispensación y calidad. Abierta al público en la
     * decisión 287, con aviso de que la factura electrónica y el control especial vienen después.
     */
    PHARMACY(true, EnumSet.of(CREDIT, ORDERS, QUOTES, MEDICINES)),
    /**
     * Restaurante (Fase 12b, abierto al público en la decisión 273): mesas, cocina, adiciones y pedidos (encargos). Sin
     * fiado: en restaurantes casi no se usa; se prende en Ajustes.
     */
    RESTAURANT(true, EnumSet.of(ORDERS, MODIFIERS, TABLES, KITCHEN)),
    /** Servicios (taller, impresiones, instalaciones…). */
    SERVICES(true, EnumSet.of(CREDIT, ORDERS, QUOTES)),
    /**
     * Distribuidora (decisión 401): vende al detal en el mostrador y por mayor con pedidos que salen en rutas de entrega.
     * Pedidos, rutas, fiados y cotizaciones; la lista de precios Mayorista se asigna a cada cliente.
     */
    DISTRIBUTOR(true, EnumSet.of(CREDIT, ORDERS, QUOTES, ROUTES));

    private final boolean open;
    private final Set<BusinessModule> defaultModules;

    BusinessType(boolean open, Set<BusinessModule> defaultModules) {
        this.open = open;
        this.defaultModules = defaultModules;
    }

    /** Se puede elegir al crear un negocio o en Ajustes; los demás solo los asigna el administrador de plataforma. */
    public boolean isOpen() {
        return open;
    }

    /** Módulos con que arranca un negocio de este tipo (copia: se puede modificar). */
    public Set<BusinessModule> defaultModules() {
        return EnumSet.copyOf(defaultModules);
    }
}
