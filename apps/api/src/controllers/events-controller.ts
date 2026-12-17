import type { EventsService } from "@/services/events-service";
import type { BunRequest, Server } from "bun";

export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  connect(_req: BunRequest) {
    const stream = this.eventsService.connect();

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      },
    });
  }

  routes() {
    return {
      "/events": {
        GET: (req: BunRequest, server: Server<undefined>) => {
          server.timeout(req, 0);

          return this.connect(req);
        },
      },
    };
  }
}
