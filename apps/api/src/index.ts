import { EventsController } from "./controllers/events-controller";
import { OrdersController } from "./controllers/orders-controller";
import { env } from "./env";
import { OrdersRepository } from "./repositories/orders-repository";
import { AppError } from "./services/errors/order-errors";
import { EventsService } from "./services/events-service";
import { OrdersService } from "./services/orders-service";
import { connectDb } from "./utils/db-connection";

async function main() {
  const db = await connectDb(env.DATABASE_URL);

  const ordersRepository = new OrdersRepository(db);
  const eventsService = new EventsService();
  const ordersService = new OrdersService(ordersRepository, eventsService);

  const ordersController = new OrdersController(ordersService);
  const eventsController = new EventsController(eventsService);

  const server = Bun.serve({
    routes: {
      "/healthz": new Response("OK"),
      ...ordersController.routes(),
      ...eventsController.routes(),
    },
    error(error) {
      if (error instanceof AppError) {
        return Response.json(
          { error: error.name, message: error.message },
          { status: error.statusCode },
        );
      }
      console.error(error);
      return Response.json({ error: "internal_error" }, { status: 500 });
    },
  });

  console.log(`Server running at ${server.url}`);
}

main();
