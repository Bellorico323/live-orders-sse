import type { BunRequest } from "bun";
import { z } from "zod";
import type { OrdersService } from "@/services/orders-service";

const createOrderSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  customer: z.string().min(1),
  items: z
    .array(
      z.object({
        name: z.string().min(1),
        valueInCents: z.number().int().nonnegative(),
      }),
    )
    .min(1),
});

const updateOrderSchema = z
  .object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    customer: z.string().min(1).optional(),
  })
  .strict();

export class OrdersController {
  constructor(private ordersService: OrdersService) {}

  async create(req: BunRequest) {
    const body = await req.json().catch(() => null);
    const result = createOrderSchema.safeParse(body);

    if (!result.success) {
      return Response.json(
        { error: "validation_error", details: z.flattenError(result.error) },
        { status: 422 },
      );
    }

    const order = await this.ordersService.create(result.data);
    return Response.json(order, { status: 201 });
  }

  async getById(req: BunRequest<"/orders/:id">) {
    const parsedId = z.uuid().safeParse(req.params.id);

    if (!parsedId.success) {
      return Response.json(
        {
          error: "validation_error",
          details: z.flattenError(parsedId.error),
        },
        { status: 422 },
      );
    }

    const order = await this.ordersService.getById(parsedId.data);
    return Response.json(order);
  }

  async getMany() {
    const orders = await this.ordersService.list();
    return Response.json({ data: orders });
  }

  async update(req: BunRequest) {}

  routes() {
    return {
      "/orders": {
        GET: () => this.getMany(),
        POST: (req: BunRequest) => this.create(req),
      },
      "/orders/:id": {
        GET: (req: BunRequest<"/orders/:id">) => this.getById(req),
      },
    };
  }
}
