import type { OrderEventsRepository } from "@/repositories/order-events-repository";
import type { EventsService } from "@/services/events-service";
import type { BunRequest, Server } from "bun";
import z from "zod";

const seqSchema = z.object({
  lastEventId: z.coerce.number().int().nonnegative().nullable(),
  since: z.coerce.number().int().nonnegative().nullable(),
});

export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly orderEventRepository: OrderEventsRepository,
  ) {}

  connect(_req: BunRequest) {
    const { stream } = this.eventsService.connect();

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
        GET: async (req: BunRequest, server: Server<undefined>) => {
          server.timeout(req, 0);

          const lastEventId = req.headers.get("last-event-id");
          const since = new URL(req.url).searchParams.get("since");

          const { success, data, error } = seqSchema.safeParse({
            lastEventId,
            since,
          });

          if (!success) {
            return Response.json(
              { error: "validation_error", details: z.flattenError(error) },
              { status: 422 },
            );
          }

          const lastSeq = data.lastEventId ?? data.since;

          if (lastSeq === null) {
            return this.connect(req);
          }

          const { stream, client } = this.eventsService.connect();

          const orderEvents =
            await this.orderEventRepository.listSince(lastSeq);

          for (const event of orderEvents) {
            this.eventsService.sendToClient(
              client,
              event.type,
              event.order,
              String(event.seq),
            );
          }

          return new Response(stream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
            },
          });
        },
      },
    };
  }
}
