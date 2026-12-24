import type { SQL } from "bun";
import type { EventHandler } from "./contracts/EventHandler";
import type { OrderEvent } from "@/repositories/types/order-event";

const CHANNEL = "order_events";

export class PostgresEventHandler implements EventHandler {
  constructor(private db: SQL) {}

  async publish(event: OrderEvent) {
    await this.db.notify(CHANNEL, JSON.stringify(event));
  }

  async subscribe(
    callback: (event: OrderEvent) => void,
  ): Promise<() => Promise<void>> {
    const subscription = await this.db.listen(CHANNEL, (raw) => {
      const event = JSON.parse(raw);
      callback(event);
    });

    return () => subscription.unlisten();
  }
}
