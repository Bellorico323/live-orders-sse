export class EventsService {
  private clients = new Set<ReadableStreamDefaultController>();
  private encoder = new TextEncoder();

  private send(
    controller: ReadableStreamDefaultController,
    event: string,
    data: unknown,
  ) {
    controller.enqueue(
      this.encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
    );
  }

  public broadcast(event: string, data: unknown) {
    for (const client of this.clients) {
      try {
        this.send(client, event, data);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  connect() {
    let ctrl: ReadableStreamDefaultController;
    let ping: Timer;

    return new ReadableStream({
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
  }
}
