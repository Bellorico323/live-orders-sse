import type { OrderEventsRepository } from "@/repositories/order-events-repository";
import type { OrderEvent } from "@/repositories/types/order-event";

interface BufferEvents {
  event: string;
  data: unknown;
  id: string;
}

interface StreamClient {
  controller: ReadableStreamDefaultController;
  replaying: boolean;
  buffer: BufferEvents[];
}

const PING_INTERVAL = 10000; // 10s
const LAST_SEQ_TIMEOUT = 2000; // 2s
export const MAX_REPLAY = 5000;

export class EventsService {
  constructor(private readonly orderEventsRepository: OrderEventsRepository) {}

  listBetween(after: number, before: number): Promise<OrderEvent[]> {
    return this.orderEventsRepository.listBetween(after, before);
  }

  private clients = new Set<StreamClient>();
  private encoder = new TextEncoder();
  private pingTimer: Timer | undefined = undefined;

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
      // Um a mais, só para saber se passou do limite.
      remainingEvents = await this.orderEventsRepository.listSince(
        lastSeq,
        MAX_REPLAY + 1,
      );
    } catch (error) {
      console.error(`Falha no replay a partir do seq ${lastSeq}:`, error);
      // Encerrar o stream faz o EventSource reconectar com o mesmo cursor.
      this.close(client);
      return;
    }

    // Atrasado demais: sai mais barato o cliente buscar a lista de novo.
    if (remainingEvents.length > MAX_REPLAY) {
      this.sendToClient(client, "resync", {});
      this.close(client);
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
          replaying: isReplaying,
          buffer: [],
        };

        this.clients.add(streamClient);
        client = streamClient;

        controller.enqueue(this.encoder.encode(": ok\n\n"));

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
    this.clients.delete(client);
  }

  private close(client: StreamClient) {
    this.disconnect(client);

    try {
      client.controller.close();
    } catch {
      // O cliente já saiu: o stream já está fechado.
    }
  }

  start() {
    this.pingTimer = setInterval(() => this.ping(), PING_INTERVAL);
  }

  stop() {
    clearInterval(this.pingTimer);
  }

  private async ping() {
    const lastSeq = await this.readLastSeq();

    for (const client of this.clients) {
      this.sendToClient(client, "ping", {
        time: new Date(),
        lastSeq: client.replaying ? null : lastSeq,
      });
    }
  }

  private async readLastSeq(): Promise<number | null> {
    const timeout = Bun.sleep(LAST_SEQ_TIMEOUT).then(() => {
      throw new Error(`sem resposta em ${LAST_SEQ_TIMEOUT}ms`);
    });

    try {
      return await Promise.race([
        this.orderEventsRepository.lastSeq(),
        timeout,
      ]);
    } catch (error) {
      console.error("Falha ao ler o último seq para o ping:", error);
      return null;
    }
  }
}
