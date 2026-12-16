CREATE TABLE IF NOT EXISTS orders (
	id 					UUID PRIMARY KEY DEFAULT uuidv7(),
	title 			TEXT NOT NULL,
	description TEXT NOT NULL,
	customer		TEXT NOT NULL,
	version 		INT NOT NULL DEFAULT 1,
	status 			TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'shipped', 'delivered', 'canceled')),
	created_at	TIMESTAMPTZ NOT NULL DEFAULT now(),
	updated_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS order_items (
	id UUID PRIMARY KEY DEFAULT uuidv7(),
	order_id UUID NOT NULL REFERENCES orders (id),
	name TEXT NOT NULL,
	value_in_cents BIGINT NOT NULL CHECK (value_in_cents >= 0),
	created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_events  (
	seq BIGSERIAL PRIMARY KEY,
	order_id UUID NOT NULL REFERENCES orders (id),
	type TEXT NOT NULL CHECK (type IN ('order_created', 'status_changed')),
	payload JSONB NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

	CONSTRAINT uq_seq UNIQUE (seq)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_events_order_id ON order_events (order_id);
