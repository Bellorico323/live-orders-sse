export class EventsService {
  private clients = new Set<ReadableStreamDefaultController>();
  private encoder = new TextEncoder();

  private send(
    controller: ReadableStreamDefaultController,
    event: string,
    data: unknown,
    id?: string,
  ) {
    controller.enqueue(
      this.encoder.encode(
        `${id ? "id: " + id + "\n" : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
      ),
    );
  }

  public sendToClient(
    client: ReadableStreamDefaultController,
    event: string,
    data: unknown,
    id?: string,
  ) {
    try {
      this.send(client, event, data, id);
    } catch {
      this.clients.delete(client);
    }
  }

  public broadcast(event: string, data: unknown, id?: string) {
    for (const client of this.clients) {
      try {
        this.send(client, event, data, id);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  connect() {
    let ctrl!: ReadableStreamDefaultController;
    let ping: Timer;

    const stream = new ReadableStream({
      start: (controller) => {
        ctrl = controller;
        this.clients.add(controller);

        ping = setInterval(() => {
          controller.enqueue(this.encoder.encode(": ping\n\n"));
        }, 15000);
      },
      cancel: () => {
        this.clients.delete(ctrl);
        clearInterval(ping);
      },
    });

    return { stream, client: ctrl };
  }
}
