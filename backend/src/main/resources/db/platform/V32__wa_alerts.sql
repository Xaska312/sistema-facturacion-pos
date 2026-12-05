-- =====================================================================
-- Decisión 391: avisos de la línea de atención (WhatsApp 324 y chat de xaska.co). Cada persona de la consola elige
-- de qué le avisan (nada, solo cuando Aska necesita a una persona, o también cada conversación nueva) y por dónde
-- (su correo, su WhatsApp personal), con horas de silencio para el WhatsApp. Sin fila, los valores por defecto.
-- =====================================================================

CREATE TABLE platform.wa_alert_prefs (
    user_id        UUID         PRIMARY KEY REFERENCES platform.users (id) ON DELETE CASCADE,
    events         VARCHAR(10)  NOT NULL DEFAULT 'HANDOFF',
    by_email       BOOLEAN      NOT NULL DEFAULT FALSE,
    by_whatsapp    BOOLEAN      NOT NULL DEFAULT FALSE,
    whatsapp_phone VARCHAR(15),
    quiet_from     SMALLINT,
    quiet_to       SMALLINT,
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_wa_alert_events CHECK (events IN ('OFF', 'HANDOFF', 'ALL')),
    CONSTRAINT ck_wa_alert_quiet CHECK ((quiet_from IS NULL AND quiet_to IS NULL)
        OR (quiet_from BETWEEN 0 AND 23 AND quiet_to BETWEEN 0 AND 23))
);
