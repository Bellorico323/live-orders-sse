import {
  toOrder,
  toOrderItem,
  type OrderItemRow,
  type OrderRow,
} from "@/mappers/order";
import type { SQL } from "bun";
import type {
  CreateOrderInput,
  Order,
  OrderItem,
  OrderStatus,
  OrderWithItems,
  UpdateOrderInput,
} from "./types/order";

export class OrdersRepository {
  constructor(private db: SQL) {}

  async create(data: CreateOrderInput): Promise<OrderWithItems> {
    return this.db.begin(async (tx) => {
      const [orderRow] = (await tx`
        INSERT INTO orders (title, description, customer)
        VALUES (${data.title}, ${data.description}, ${data.customer})
        RETURNING *
      `) as OrderRow[];

      if (!orderRow) throw new Error("INSERT em orders não retornou linha");

      const rows = data.items.map((item) => ({
        order_id: orderRow.id,
        name: item.name,
        value_in_cents: item.valueInCents,
      }));

      const itemRows = (await tx`
        INSERT INTO order_items ${tx(rows)}
        RETURNING *
      `) as OrderItemRow[];

      return { ...toOrder(orderRow), items: itemRows.map(toOrderItem) };
    });
  }

  async update(id: string, data: UpdateOrderInput): Promise<Order | null> {
    const fields = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );

    if (Object.keys(fields).length === 0) return null;

    const [row] = (await this.db`
      UPDATE orders
      SET ${this.db(fields)},
          version = version + 1,
          updated_at = now()
      WHERE id = ${id}
      RETURNING *
    `) as OrderRow[];

    return row ? toOrder(row) : null;
  }

  async updateStatus(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
  ): Promise<Order | null> {
    const [row] = (await this.db`
    UPDATE orders
    SET status = ${to},
        version = version + 1,
        updated_at = now()
    WHERE id = ${id} AND status = ${from}
    RETURNING *
  `) as OrderRow[];

    return row ? toOrder(row) : null;
  }

  async getMany(): Promise<Order[]> {
    const rows = (await this.db`
      SELECT * FROM orders
      ORDER BY id DESC
    `) as OrderRow[];

    return rows.map(toOrder);
  }

  async getOrderItems(orderId: string): Promise<OrderItem[]> {
    const rows = (await this.db`
      SELECT * FROM order_items
      WHERE order_id = ${orderId}
      ORDER BY created_at ASC
    `) as OrderItemRow[];

    return rows.map(toOrderItem);
  }

  async getOrderById(id: string): Promise<OrderWithItems | null> {
    const [row] = (await this.db`
      SELECT * FROM orders WHERE id = ${id}
    `) as OrderRow[];

    if (!row) return null;

    const items = await this.getOrderItems(id);
    return { ...toOrder(row), items };
  }

  async countActive(): Promise<number> {
    const [row] = (await this.db`
			SELECT count(*)::int AS count
			FROM orders
			WHERE status NOT IN ('delivered', 'canceled')
		`) as { count: number }[];

    return row?.count ?? 0;
  }

  async getRandomActive(): Promise<Order | null> {
    const [row] = (await this.db`
			SELECT
				*
			FROM orders
			WHERE status NOT IN ('delivered', 'canceled')
			ORDER BY random()
			LIMIT 1;
		`) as OrderRow[];

    return row ? toOrder(row) : null;
  }
}
