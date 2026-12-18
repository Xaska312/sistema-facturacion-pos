-- =====================================================================
-- Decisión 400: la cocina marca cada producto de la comanda cuando lo termina (la comida no sale toda a la vez).
-- prepared_at / prepared_by: cuándo y quién lo marcó listo en la pantalla de cocina; NULL = aún no.
-- =====================================================================

ALTER TABLE tab_items
    ADD COLUMN prepared_at  TIMESTAMPTZ,
    ADD COLUMN prepared_by  UUID;

-- Solo lo que ya salió a cocina puede quedar listo.
ALTER TABLE tab_items ADD CONSTRAINT ck_tab_items_prepared CHECK (prepared_at IS NULL OR ticket_id IS NOT NULL);
