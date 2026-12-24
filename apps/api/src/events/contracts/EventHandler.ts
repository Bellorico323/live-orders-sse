import type { OrderEvent } from "@/repositories/types/order-event";

export interface EventHandler {
  publish(event: OrderEvent): Promise<void>;
  subscribe(
    callback: (event: OrderEvent) => void,
  ): Promise<() => Promise<void>>;
}
