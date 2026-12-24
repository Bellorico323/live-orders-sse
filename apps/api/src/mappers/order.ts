import type { Order, OrderItem, OrderStatus } from "@/repositories/types/order";

export interface OrderRow {
  id: string;
  title: string;
  description: string;
  customer: string;
  status: OrderStatus;
  version: number;
  created_at: string;
  updated_at: string | null;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  name: string;
  value_in_cents: string | number; // BIGINT pode vir como string
  created_at: Date;
}

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    customer: row.customer,
    status: row.status,
    version: row.version,
    createdAt: new Date(row.created_at),
    updatedAt: row.updated_at ? new Date(row.updated_at) : null,
  };
}

export function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    name: row.name,
    valueInCents: Number(row.value_in_cents),
    createdAt: row.created_at,
  };
}
