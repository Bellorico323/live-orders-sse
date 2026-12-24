import type { EventsService } from "@/services/events-service";
import type { BunRequest, Server } from "bun";
import z from "zod";

const seqSchema = z.object({
  lastEventId: z.coerce.number().int().nonnegative().nullable(),
  since: z.coerce.number().int().nonnegative().nullable(),
});

export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  connect(_req: BunRequest, lastSeq: number | null) {
    const stream = this.eventsService.connect({ lastSeq });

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

          return this.connect(req, lastSeq);
        },
      },
    };
  }
}
