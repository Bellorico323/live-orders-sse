import type { Order } from "./order";

export type OrderEventType =
  "order_created" | "status_changed" | "order_updated";

export interface OrderEvent {
  order: Order;
  seq: number;
  type: OrderEventType;
}
