-- O CHECK inline da 001 recebeu o nome padrão do Postgres: <tabela>_<coluna>_check
ALTER TABLE order_events DROP CONSTRAINT IF EXISTS order_events_type_check;

ALTER TABLE order_events
	ADD CONSTRAINT order_events_type_check
	CHECK (type IN ('order_created', 'status_changed', 'order_updated'));

-- Na 001, PRIMARY KEY e UNIQUE (seq) na mesma coluna foram fundidas pelo Postgres
-- numa constraint só: a PK, mas com o nome uq_seq. Não há índice duplicado; só o
-- nome engana. Renomeia para o padrão (DROP aqui apagaria a PRIMARY KEY).
ALTER TABLE order_events RENAME CONSTRAINT uq_seq TO order_events_pkey;
