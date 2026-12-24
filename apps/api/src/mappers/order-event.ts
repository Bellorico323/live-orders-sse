import type { Order } from "@/repositories/types/order";
import type {
  OrderEvent,
  OrderEventType,
} from "@/repositories/types/order-event";

export interface OrderEventRow {
  seq: string | number;
  order_id: string;
  type: string;
  payload: Order;
  created_at: Date;
}

export function toOrderEvent(row: OrderEventRow): OrderEvent {
  return {
    seq: Number(row.seq),
    type: row.type as OrderEventType,
    order: row.payload,
  };
}
