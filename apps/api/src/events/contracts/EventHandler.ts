import type { Order } from "@/repositories/types/order";

export type OrderEventType =
  | "order_created"
  | "status_changed"
  | "order_updated";

export interface EventHandler {
  publish(type: OrderEventType, payload: Order): Promise<void>;
  subscribe(
    callback: (type: OrderEventType, payload: Order) => void,
  ): Promise<() => Promise<void>>;
}
