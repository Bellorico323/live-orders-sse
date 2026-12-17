import type { SQL } from "bun";
import type { EventHandler, OrderEventType } from "./contracts/EventHandler";
import type { Order } from "@/repositories/types/order";

const CHANNEL = "order_events";

export class PostgresEventHandler implements EventHandler {
  constructor(private db: SQL) {}

  async publish(type: OrderEventType, payload: Order) {
    await this.db.notify(CHANNEL, JSON.stringify({ type, payload }));
  }

  async subscribe(
    callback: (type: OrderEventType, payload: Order) => void,
  ): Promise<() => Promise<void>> {
    const subscription = await this.db.listen(CHANNEL, (raw) => {
      const { type, payload } = JSON.parse(raw);
      callback(type, payload);
    });

    return () => subscription.unlisten();
  }
}
