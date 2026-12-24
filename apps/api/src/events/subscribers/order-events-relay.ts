import type { EventsService } from "@/services/events-service";
import type { EventHandler } from "../contracts/EventHandler";

export class OrderEventsRelay {
  private unlisten: null | (() => Promise<void>) = null;

  constructor(
    private readonly eventHandler: EventHandler,
    private readonly eventsService: EventsService,
  ) {}

  async start() {
    this.unlisten = await this.eventHandler.subscribe((event) => {
      this.eventsService.broadcast(event.type, event.order, String(event.seq));
    });
  }

  async stop() {
    if (!this.unlisten) return;
    await this.unlisten();
    this.unlisten = null;
  }
}
