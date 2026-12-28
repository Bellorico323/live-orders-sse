import type { EventsService } from "@/services/events-service";
import type { BunRequest, Server } from "bun";
import z from "zod";

const seqSchema = z.object({
  lastEventId: z.coerce.number().int().nonnegative().nullable(),
  since: z.coerce.number().int().nonnegative().nullable(),
});

// Teto de um pedido de buraco. Buracos maiores o cliente resolve
// reconectando o SSE (replay), não por aqui.
export const MAX_RANGE = 1000;

const rangeSchema = z
  .object({
    after: z.coerce.number().int().nonnegative(),
    before: z.coerce.number().int().positive(),
  })
  .refine((r) => r.before > r.after, {
    message: "before deve ser maior que after",
  })
  .refine((r) => r.before - r.after - 1 <= MAX_RANGE, {
    message: `no máximo ${MAX_RANGE} eventos por pedido`,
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
      // GET /events/range?after=100&before=102 → { data: OrderEvent[] }
      "/events/range": {
        GET: async (req: BunRequest) => {
          const params = new URL(req.url).searchParams;

          const { success, data, error } = rangeSchema.safeParse({
            after: params.get("after"),
            before: params.get("before"),
          });

          if (!success) {
            return Response.json(
              { error: "validation_error", details: z.flattenError(error) },
              { status: 422 },
            );
          }

          const events = await this.eventsService.listBetween(
            data.after,
            data.before,
          );

          return Response.json({ data: events });
        },
      },
    };
  }
}
