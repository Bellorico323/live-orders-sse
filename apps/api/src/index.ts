import { OrdersController } from "./controllers/orders-controller";
import { env } from "./env";
import { OrdersRepository } from "./repositories/orders-repository";
import { OrdersService } from "./services/orders-service";
import { connectDb } from "./utils/db-connection";

async function main() {
  const db = await connectDb(env.DATABASE_URL);

  const ordersRepository = new OrdersRepository(db);
  const ordersService = new OrdersService(ordersRepository);
  const ordersController = new OrdersController(ordersService);

  const server = Bun.serve({
    routes: {
      "/healthz": new Response("OK"),
      ...ordersController.routes(),
    },
  });

  console.log(`Server running at ${server.url}`);
}

main();
