import { afterEach, describe, expect, jest, spyOn, test } from "bun:test";
import type { OrderEventsRepository } from "@/repositories/order-events-repository";
import type { OrderEvent } from "@/repositories/types/order-event";
import { EventsService, MAX_REPLAY } from "./events-service";

function orderEvent(seq: number): OrderEvent {
  return {
    seq,
    type: "status_changed",
    order: {
      id: `order-${seq}`,
      title: "Pedido",
      description: "",
      customer: "Emma",
      status: "shipped",
      version: 2,
      createdAt: new Date(0),
      updatedAt: null,
    },
  };
}

function setup({ lastSeq = async () => 0 } = {}) {
  // O teste decide quando a leitura do log termina: é nesse intervalo que os
  // eventos ao vivo precisam ir para o buffer.
  const log = Promise.withResolvers<OrderEvent[]>();

  const service = new EventsService({
    listSince: () => log.promise,
    lastSeq,
  } as unknown as OrderEventsRepository);

  return {
    service,
    log,
    publish(...seqs: number[]) {
      for (const seq of seqs) {
        const { type, order } = orderEvent(seq);
        service.broadcast(type, order, String(seq));
      }
    },
  };
}

// Lê o stream em segundo plano, como um cliente SSE.
function listen(stream: ReadableStream) {
  const reader = stream.getReader();
  const client = {
    text: "",
    ended: false,
    ids: () =>
      [...client.text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1])),
    pings: () =>
      [...client.text.matchAll(/^event: ping\ndata: (.*)$/gm)].map(
        (m) => JSON.parse(m[1]!).lastSeq as number | null,
      ),
    leave: () => reader.cancel(),
  };

  void (async () => {
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      client.text += decoder.decode(value);
    }
    client.ended = true;
  })();

  return client;
}

// Deixa as promises pendentes (replay, leitura do stream) andarem.
const flush = () => Bun.sleep(1);

function silenceErrors() {
  return spyOn(console, "error").mockImplementation(() => {});
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("ao conectar, envia algo na hora para o navegador abrir o stream", async () => {
  const { service } = setup();
  const client = listen(service.connect({ lastSeq: null }));
  await flush();

  expect(client.text).toBe(": ok\n\n");
});

describe("replay", () => {
  test("sem cursor, o cliente entra direto ao vivo", async () => {
    const { service, publish } = setup();
    const client = listen(service.connect({ lastSeq: null }));

    publish(1, 2);
    await flush();

    expect(client.ids()).toEqual([1, 2]);
  });

  test("evento que está no log e no buffer é enviado uma vez só", async () => {
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    publish(3, 4);
    await flush();
    expect(client.ids()).toEqual([]);

    log.resolve([orderEvent(1), orderEvent(2), orderEvent(3)]);
    await flush();
    publish(5);
    await flush();

    expect(client.ids()).toEqual([1, 2, 3, 4, 5]);
  });

  test("replay vazio não descarta o que está no buffer", async () => {
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 3 }));

    publish(4);
    log.resolve([]);
    await flush();
    publish(5);
    await flush();

    expect(client.ids()).toEqual([4, 5]);
  });

  test("com o buffer vazio, o cliente passa a receber ao vivo", async () => {
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    log.resolve([orderEvent(1), orderEvent(2)]);
    await flush();
    publish(3, 4);
    await flush();

    expect(client.ids()).toEqual([1, 2, 3, 4]);
  });

  test("se a leitura do log falha, o stream é encerrado", async () => {
    const consoleError = silenceErrors();
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    publish(1);
    log.reject(new Error("db caiu"));
    await flush();
    publish(2);
    await flush();

    expect(client.ended).toBe(true);
    expect(client.ids()).toEqual([]);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  test("replay no limite é enviado inteiro", async () => {
    const { service, log } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    log.resolve(
      Array.from({ length: MAX_REPLAY }, (_, i) => orderEvent(i + 1)),
    );
    await Bun.sleep(100);

    expect(client.ids()).toHaveLength(MAX_REPLAY);
    expect(client.ended).toBe(false);
  });

  test("replay acima do limite pede resync e encerra", async () => {
    const { service, log } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    log.resolve(
      Array.from({ length: MAX_REPLAY + 1 }, (_, i) => orderEvent(i + 1)),
    );
    await flush();

    expect(client.text).toBe(": ok\n\nevent: resync\ndata: {}\n\n");
    expect(client.ended).toBe(true);
    expect(service["clients"].size).toBe(0);
  });

  test("cliente que sai durante a leitura é removido", async () => {
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    await client.leave();
    log.resolve([orderEvent(1)]);
    await flush();
    publish(2);
    await flush();

    expect(service["clients"].size).toBe(0);
  });

  test("cliente sai e a leitura falha: é removido e nenhum erro escapa", async () => {
    silenceErrors();
    const { service, log, publish } = setup();
    const client = listen(service.connect({ lastSeq: 0 }));

    await client.leave();
    log.reject(new Error("db caiu"));
    await flush();
    publish(1);
    await flush();

    expect(service["clients"].size).toBe(0);
  });
});

describe("ping", () => {
  // Chama o ping privado direto, para não depender do intervalo de 10s.
  const ping = (service: EventsService) => service["ping"]();

  test("leva o último seq, e não tem id", async () => {
    const { service } = setup({ lastSeq: async () => 7 });
    const client = listen(service.connect({ lastSeq: null }));

    await ping(service);
    await flush();

    expect(client.pings()).toEqual([7]);
    expect(client.ids()).toEqual([]);
  });

  test("em replay vai sem o seq, e com ele quando o replay acaba", async () => {
    const { service, log } = setup({ lastSeq: async () => 7 });
    const client = listen(service.connect({ lastSeq: 3 }));

    await ping(service);
    await flush();
    expect(client.pings()).toEqual([null]);

    log.resolve([]);
    await flush();
    await ping(service);
    await flush();
    expect(client.pings()).toEqual([null, 7]);
  });

  test("sai sem o seq se o banco falhar", async () => {
    const consoleError = silenceErrors();
    const { service } = setup({
      lastSeq: async () => {
        throw new Error("db caiu");
      },
    });
    const client = listen(service.connect({ lastSeq: null }));

    await ping(service);
    await flush();

    expect(client.pings()).toEqual([null]);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  // Espera de verdade o limite de 2s.
  test("sai sem o seq se o banco travar", async () => {
    silenceErrors();
    const { service } = setup({ lastSeq: () => new Promise(() => {}) });
    const client = listen(service.connect({ lastSeq: null }));

    await ping(service);
    await flush();

    expect(client.pings()).toEqual([null]);
  });

  test("start repete a cada 10s, e stop interrompe", () => {
    jest.useFakeTimers();
    const lastSeq = jest.fn(async () => 7);
    const { service } = setup({ lastSeq });

    service.start();
    jest.advanceTimersByTime(20_000);
    expect(lastSeq).toHaveBeenCalledTimes(2);

    service.stop();
    jest.advanceTimersByTime(20_000);
    expect(lastSeq).toHaveBeenCalledTimes(2);
  });
});
