-- =====================================================================
-- Decisión 401: tipo de negocio Distribuidora (DISTRIBUTOR) y módulo Rutas de entrega (ROUTES, necesita Pedidos).
-- Ningún negocio que ya existe cambia: Rutas se prende en Ajustes (o al elegir Distribuidora).
-- =====================================================================

ALTER TABLE platform.tenants DROP CONSTRAINT ck_tenants_business_type;
ALTER TABLE platform.tenants
    ADD CONSTRAINT ck_tenants_business_type
        CHECK (business_type IN ('RETAIL', 'PHARMACY', 'RESTAURANT', 'SERVICES', 'DISTRIBUTOR'));

ALTER TABLE platform.tenants DROP CONSTRAINT ck_tenants_modules;
ALTER TABLE platform.tenants
    ADD CONSTRAINT ck_tenants_modules CHECK (modules ~
        '^((CREDIT|ORDERS|QUOTES|VARIANTS|SCALE|MODIFIERS|TABLES|KITCHEN|MEDICINES|ROUTES)(,(CREDIT|ORDERS|QUOTES|VARIANTS|SCALE|MODIFIERS|TABLES|KITCHEN|MEDICINES|ROUTES))*)?$');

-- Rutas viene en los planes que traen Pedidos (Negocio y Empresa).
UPDATE platform.plans
SET modules = modules || ',ROUTES'
WHERE modules ~ '(^|,)ORDERS(,|$)'
  AND modules !~ '(^|,)ROUTES(,|$)';
