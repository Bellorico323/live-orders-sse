import type { OrderEventsRepository } from "@/repositories/order-events-repository";
import type { OrderEvent } from "@/repositories/types/order-event";

interface BufferEvents {
  event: string;
  data: unknown;
  id: string;
}

interface StreamClient {
  controller: ReadableStreamDefaultController;
  ping: Timer;
  replaying: boolean;
  buffer: BufferEvents[];
}

const PING_INTERVAL = 10000; // 10s

export class EventsService {
  constructor(private readonly orderEventsRepository: OrderEventsRepository) {}

  listBetween(after: number, before: number): Promise<OrderEvent[]> {
    return this.orderEventsRepository.listBetween(after, before);
  }

  private clients = new Set<StreamClient>();
  private encoder = new TextEncoder();

  private send(
    client: StreamClient,
    event: string,
    data: unknown,
    id?: string,
  ) {
    client.controller.enqueue(
      this.encoder.encode(
        `${id ? "id: " + id + "\n" : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
      ),
    );
  }

  public sendToClient(
    client: StreamClient,
    event: string,
    data: unknown,
    id?: string,
  ) {
    try {
      this.send(client, event, data, id);
    } catch {
      this.disconnect(client);
    }
  }

  public broadcast(event: string, data: unknown, id: string) {
    for (const client of this.clients) {
      try {
        if (client.replaying) {
          client.buffer.push({ event, data, id });
          continue;
        }

        this.send(client, event, data, id);
      } catch {
        this.disconnect(client);
      }
    }
  }

  async finishBuffer(client: StreamClient, lastSeq: number) {
    let remainingEvents: OrderEvent[];

    try {
      remainingEvents = await this.orderEventsRepository.listSince(lastSeq);
    } catch (error) {
      console.error(`Falha no replay a partir do seq ${lastSeq}:`, error);
      this.disconnect(client);

      // Encerrar o stream faz o EventSource reconectar com o mesmo cursor.
      try {
        client.controller.close();
      } catch {
        // O cliente já saiu durante a leitura: o stream já está fechado.
      }

      return;
    }

    const higherSeq = remainingEvents.at(-1)?.seq ?? lastSeq;

    for (const orderEvent of remainingEvents) {
      this.sendToClient(
        client,
        orderEvent.type,
        orderEvent.order,
        String(orderEvent.seq),
      );
    }

    for (const bufferItem of client.buffer) {
      if (Number(bufferItem.id) > higherSeq) {
        this.sendToClient(
          client,
          bufferItem.event,
          bufferItem.data,
          bufferItem.id,
        );
      }
    }

    client.buffer = [];
    client.replaying = false;
  }

  connect({ lastSeq }: { lastSeq: number | null } = { lastSeq: null }) {
    let client!: StreamClient;

    const stream = new ReadableStream({
      start: async (controller) => {
        let isReplaying = lastSeq !== null ? true : false;

        const streamClient: StreamClient = {
          controller,
          ping: setInterval(() => {
            this.sendToClient(streamClient, "ping", { time: new Date() });
          }, PING_INTERVAL),
          replaying: isReplaying,
          buffer: [],
        };

        this.clients.add(streamClient);
        client = streamClient;

        if (lastSeq !== null && lastSeq !== undefined) {
          await this.finishBuffer(client, lastSeq);
        }
      },
      cancel: () => {
        this.disconnect(client);
      },
    });

    return stream;
  }

  disconnect(client: StreamClient) {
    clearInterval(client.ping);
    this.clients.delete(client);
  }
}
