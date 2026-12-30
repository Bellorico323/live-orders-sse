import type { SQL } from "bun";
import type { Order } from "./types/order";
import type { OrderEvent, OrderEventType } from "./types/order-event";
import { toOrderEvent, type OrderEventRow } from "@/mappers/order-event";

export class OrderEventsRepository {
  constructor(private db: SQL) {}

  async append(
    tx: SQL,
    type: OrderEventType,
    order: Order,
  ): Promise<OrderEvent> {
    const LOCK_ID = 3291087;
    await tx`SELECT pg_advisory_xact_lock(${LOCK_ID})`;

    const [row] = (await tx`
			INSERT INTO order_events (
				order_id,
				type,
				payload
			) VALUES (
				${order.id},
				${type},
				${order}
			) RETURNING *;
		`) as OrderEventRow[];

    if (!row) throw new Error("INSERT em order_events não retornou linha");

    return toOrderEvent(row);
  }

  async listSince(seq: number, limit: number): Promise<OrderEvent[]> {
    const orderEvents = (await this.db`
			SELECT
				*
			FROM order_events
			WHERE seq > ${seq}
			ORDER BY seq
			LIMIT ${limit};
		`) as OrderEventRow[];

    return orderEvents.map(toOrderEvent);
  }

  // Trecho do log estritamente entre `after` e `before`. Números que não
  // aparecem aqui não existem no log (rollback consumiu o seq).
  async listBetween(after: number, before: number): Promise<OrderEvent[]> {
    const orderEvents = (await this.db`
			SELECT
				*
			FROM order_events
			WHERE seq > ${after} AND seq < ${before}
			ORDER BY seq;
		`) as OrderEventRow[];

    return orderEvents.map(toOrderEvent);
  }

  async lastSeq(tx?: SQL): Promise<number> {
    if (!tx) tx = this.db;

    const [row] = (await tx`
			SELECT
				COALESCE(MAX(seq), 0) as seq
			FROM order_events
		`) as Record<"seq", string>[];

    if (!row) return 0;

    return Number(row.seq);
  }
}
