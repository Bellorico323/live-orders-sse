import { EventsController } from "./controllers/events-controller";
import { OrdersController } from "./controllers/orders-controller";
import { env } from "./env";
import { PostgresEventHandler } from "./events/postgres-event-handler";
import { OrderEventsRelay } from "./events/subscribers/order-events-relay";
import { OrderEventsRepository } from "./repositories/order-events-repository";
import { OrdersRepository } from "./repositories/orders-repository";
import { AppError } from "./services/errors/order-errors";
import { EventsService } from "./services/events-service";
import { OrdersService } from "./services/orders-service";
import { connectDb } from "./utils/db-connection";

async function main() {
  const db = await connectDb(env.DATABASE_URL);
  const eventHandler = new PostgresEventHandler(db);

  const ordersRepository = new OrdersRepository(db);
  const orderEventsRepository = new OrderEventsRepository(db);
  const eventsService = new EventsService(orderEventsRepository);
  const ordersService = new OrdersService(
    db,
    ordersRepository,
    orderEventsRepository,
    eventHandler,
  );

  const ordersController = new OrdersController(ordersService);
  const eventsController = new EventsController(eventsService);

  const orderEventsRelay = new OrderEventsRelay(eventHandler, eventsService);
  await orderEventsRelay.start();
  await eventsService.start();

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

  let shuttingDown = false;
  return async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    await server.stop(true);
    await orderEventsRelay.stop();
    await eventsService.stop();
    await db.close();
    process.exit(0);
  };
}

const shutdown = await main();

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
