-- =====================================================================
-- Decisión 401: rutas de entrega para distribuidoras (módulo Rutas, necesita Pedidos).
-- - Una ruta agrupa pedidos abiertos que salen juntos con un repartidor (nombre y celular; no necesita usuario).
-- - Cada parada es un pedido, en el orden de la ruta. Al volver el repartidor se marca cada parada: entregado (todo o
--   parte, como la entrega de siempre: una venta con lo entregado, efectivo, transferencia o fiado) o no se entregó
--   (con el motivo). Lo que no se entregó sigue pendiente en el pedido y nunca salió del inventario: el inventario
--   solo baja con la venta de la entrega.
-- - Cerrar la ruta deja como "no se entregó" las paradas sin marcar; sus pedidos vuelven a "por despachar".
-- - Un pedido está a lo sumo en una ruta abierta (lo controla el servicio con el pedido bloqueado).
-- =====================================================================

INSERT INTO document_sequences (code, prefix, next_number) VALUES ('ROUTE', 'RUT', 1)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE delivery_routes (
    id             UUID          PRIMARY KEY,
    prefix         VARCHAR(10)   NOT NULL,
    number         BIGINT        NOT NULL,
    status         VARCHAR(12)   NOT NULL,
    route_date     DATE          NOT NULL,
    zone           VARCHAR(80),
    driver_name    VARCHAR(120)  NOT NULL,
    driver_phone   VARCHAR(20),
    notes          VARCHAR(500),
    created_by     UUID          NOT NULL,
    created_at     TIMESTAMPTZ   NOT NULL,
    updated_by     UUID,
    updated_at     TIMESTAMPTZ   NOT NULL,
    closed_by      UUID,
    closed_at      TIMESTAMPTZ,
    version        BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_delivery_routes_number UNIQUE (prefix, number),
    CONSTRAINT ck_delivery_routes_status CHECK (status IN ('OPEN', 'CLOSED')),
    CONSTRAINT ck_delivery_routes_closed CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL))
);

CREATE INDEX ix_delivery_routes_open ON delivery_routes (route_date) WHERE status = 'OPEN';
CREATE INDEX ix_delivery_routes_date ON delivery_routes (route_date DESC, number DESC);

CREATE TABLE route_stops (
    id             UUID          PRIMARY KEY,
    route_id       UUID          NOT NULL REFERENCES delivery_routes (id),
    order_id       UUID          NOT NULL REFERENCES orders (id),
    position       INTEGER       NOT NULL,
    -- PENDING: sin marcar; DELIVERED: se entregó todo lo pendiente; PARTIAL: se entregó una parte;
    -- NOT_DELIVERED: no se entregó nada (note = motivo).
    result         VARCHAR(16)   NOT NULL DEFAULT 'PENDING',
    note           VARCHAR(255),
    settled_by     UUID,
    settled_at     TIMESTAMPTZ,
    CONSTRAINT uq_route_stops_order UNIQUE (route_id, order_id),
    CONSTRAINT ck_route_stops_result CHECK (result IN ('PENDING', 'DELIVERED', 'PARTIAL', 'NOT_DELIVERED')),
    CONSTRAINT ck_route_stops_settled CHECK ((result = 'PENDING') = (settled_at IS NULL))
);

CREATE INDEX ix_route_stops_route ON route_stops (route_id, position);
CREATE INDEX ix_route_stops_order ON route_stops (order_id);

-- Las ventas de cada parada (una por entrega; puede haber más de una si se entregó por partes).
CREATE TABLE route_stop_sales (
    stop_id        UUID          NOT NULL REFERENCES route_stops (id),
    sale_id        UUID          NOT NULL REFERENCES sales (id),
    PRIMARY KEY (stop_id, sale_id)
);
