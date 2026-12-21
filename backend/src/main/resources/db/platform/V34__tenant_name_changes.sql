-- =====================================================================
-- Decisión 403: el dueño cambia el nombre comercial y la razón social de su negocio en Ajustes, una vez cada 30 días
-- (pedido de clientes que cambian de razón social). Se guarda cuándo fue el último cambio; el antes y el después
-- quedan en la auditoría del negocio y en los eventos de seguridad.
-- =====================================================================

ALTER TABLE platform.tenants ADD COLUMN names_changed_at TIMESTAMPTZ;
