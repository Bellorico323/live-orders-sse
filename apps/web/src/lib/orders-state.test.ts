import { describe, expect, test } from "bun:test";
import type { OrderEvent } from "@/http/fetch-order-events";
import type { Order } from "@/http/fetch-orders";
import {
  applyEvents,
  compareWithServer,
  removeFinished,
  toOrdersState,
} from "./orders-state";

function order(
  id: string,
  status: Order["status"] = "pending",
  version = 1,
): Order {
  return {
    id,
    title: id,
    description: "",
    customer: "Emma",
    status,
    version,
    createdAt: "",
    updatedAt: null,
  };
}

function event(
  seq: number,
  type: OrderEvent["type"],
  changed: Order,
): OrderEvent {
  return { seq, type, order: changed };
}

function snapshot(data: Order[] = [], lastSeq = 100) {
  return { data, finished: { delivered: 10, canceled: 5 }, lastSeq };
}

const ids = (state: { data: Order[] }) => state.data.map((o) => o.id);

describe("applyEvents", () => {
  test("pedido novo entra no topo", () => {
    const state = applyEvents(toOrdersState(snapshot([order("a")])), [
      event(101, "order_created", order("b")),
      event(102, "order_created", order("c")),
    ]);

    expect(ids(state)).toEqual(["c", "b", "a"]);
  });

  test("versão antiga não regride, e quem não mudou é o mesmo objeto", () => {
    const a = order("a", "shipped", 2);
    const b = order("b");
    const state = applyEvents(toOrdersState(snapshot([a, b])), [
      event(101, "status_changed", order("a", "pending", 1)),
    ]);

    expect(state.data[0]).toBe(a);
    expect(state.data[1]).toBe(b);
  });

  test("evento que já está no snapshot é ignorado", () => {
    const state = applyEvents(toOrdersState(snapshot()), [
      event(100, "status_changed", order("a", "delivered", 3)),
      event(99, "order_created", order("a")),
    ]);

    expect(state.data).toEqual([]);
    expect(state.finished.delivered).toBe(10);
  });

  test("finalizado conta uma vez só e não volta para a lista", () => {
    const delivered = event(103, "status_changed", order("a", "delivered", 3));
    let state = toOrdersState(snapshot([order("a")]));

    state = applyEvents(state, [delivered, delivered]);
    expect(state.data[0]?.status).toBe("delivered");

    state = removeFinished(state, new Set(["a"]));
    state = applyEvents(state, [
      event(101, "order_created", order("a")),
      event(102, "status_changed", order("a", "shipped", 2)),
      delivered,
    ]);

    expect(state.data).toEqual([]);
    expect(state.finished).toEqual({ delivered: 11, canceled: 5 });
  });

  test("editar um pedido finalizado há tempos não muda o total", () => {
    const state = applyEvents(toOrdersState(snapshot()), [
      event(101, "order_updated", order("antigo", "delivered", 4)),
    ]);

    expect(state.data).toEqual([]);
    expect(state.finished.delivered).toBe(10);
  });

  test("em qualquer ordem e com repetição, chega ao mesmo resultado", () => {
    for (let round = 0; round < 200; round++) {
      const log: OrderEvent[] = [];
      const orders: Order[] = [];
      let seq = 100;

      for (let step = 0; step < 60; step++) {
        const active = orders.filter(
          (o) => o.status === "pending" || o.status === "shipped",
        );
        const current = active[Math.floor(Math.random() * active.length)];

        if (!current || Math.random() < 0.3) {
          const created = order(`o${orders.length}`);
          orders.push(created);
          log.push(event(++seq, "order_created", { ...created }));
          continue;
        }

        current.version++;
        if (Math.random() < 0.2) {
          log.push(event(++seq, "order_updated", { ...current }));
          continue;
        }
        if (current.status === "shipped") current.status = "delivered";
        else current.status = Math.random() < 0.2 ? "canceled" : "shipped";
        log.push(event(++seq, "status_changed", { ...current }));
      }

      const received = [...log, ...log.filter(() => Math.random() < 0.3)].sort(
        () => Math.random() - 0.5,
      );

      let state = toOrdersState(snapshot());
      while (received.length > 0) {
        const batch = received.splice(0, 1 + Math.floor(Math.random() * 5));
        state = applyEvents(state, batch);
        if (Math.random() < 0.5) state = removeFinished(state);
      }
      state = removeFinished(state);

      const count = (status: Order["status"]) =>
        orders.filter((o) => o.status === status).length;
      const byId = (a: Order, b: Order) => a.id.localeCompare(b.id);
      const active = orders.filter(
        (o) => o.status === "pending" || o.status === "shipped",
      );

      expect([...state.data].sort(byId)).toEqual(active.sort(byId));
      expect(state.finished).toEqual({
        delivered: 10 + count("delivered"),
        canceled: 5 + count("canceled"),
      });
    }
  });
});

describe("compareWithServer", () => {
  test("conta os que faltam e os desatualizados", () => {
    const state = toOrdersState(snapshot([order("3"), order("2"), order("1")]));
    const server = snapshot([order("4"), order("3", "shipped", 2), order("1")]);

    // Falta o 4; o 3 está numa versão antiga; o 2 já foi finalizado.
    expect(compareWithServer(state, server)).toEqual({
      missing: 1,
      outdated: 2,
    });
  });

  test("mudanças mais novas que a resposta do servidor não são erro", () => {
    const state = applyEvents(
      toOrdersState(snapshot([order("2"), order("1")])),
      [
        event(101, "status_changed", order("2", "canceled", 2)),
        event(102, "order_created", order("3")),
      ],
    );

    expect(
      compareWithServer(
        removeFinished(state),
        snapshot([order("2"), order("1")]),
      ),
    ).toEqual({ missing: 0, outdated: 0 });
  });
});
