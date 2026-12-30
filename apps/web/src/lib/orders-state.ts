import type { OrderEvent } from "@/http/fetch-order-events";
import type { FetchOrdersResponse, Order } from "@/http/fetch-orders";

export interface OrdersState extends FetchOrdersResponse {
  // Pedidos finalizados depois do snapshot. Um evento repetido ou atrasado não
  // pode contá-los de novo nem trazê-los de volta para a lista.
  finishedIds: ReadonlySet<string>;
}

export function toOrdersState(snapshot: FetchOrdersResponse): OrdersState {
  return { ...snapshot, finishedIds: new Set() };
}

export function isFinished(order: Order) {
  return order.status === "delivered" || order.status === "canceled";
}

export function applyEvents(
  state: OrdersState,
  events: OrderEvent[],
): OrdersState {
  const finished = { ...state.finished };
  const newlyFinished = new Set<string>();
  const latest = new Map<string, Order>();

  for (const { seq, type, order } of events) {
    if (seq <= state.lastSeq) continue; // já está no snapshot

    // Só status_changed conta: order_updated também pode vir de um pedido
    // finalizado há muito tempo, que já está no total.
    if (
      type === "status_changed" &&
      (order.status === "delivered" || order.status === "canceled") &&
      !state.finishedIds.has(order.id) &&
      !newlyFinished.has(order.id)
    ) {
      newlyFinished.add(order.id);
      finished[order.status]++;
    }

    const known = latest.get(order.id);
    if (!known || known.version < order.version) latest.set(order.id, order);
  }

  // Quem não mudou continua sendo o mesmo objeto, por causa do memo das linhas.
  const merged = state.data.map((order) => {
    const next = latest.get(order.id);
    if (!next) return order;

    latest.delete(order.id);
    return order.version < next.version ? next : order;
  });

  const created = [...latest.values()].filter(
    (order) =>
      !isFinished(order) &&
      !state.finishedIds.has(order.id) &&
      !newlyFinished.has(order.id),
  );

  return {
    data: created.reverse().concat(merged),
    finished,
    lastSeq: state.lastSeq,
    finishedIds:
      newlyFinished.size > 0
        ? new Set([...state.finishedIds, ...newlyFinished])
        : state.finishedIds,
  };
}

export function removeFinished(
  state: OrdersState,
  ids?: ReadonlySet<string>,
): OrdersState {
  return {
    ...state,
    data: state.data.filter(
      (order) => !isFinished(order) || (ids && !ids.has(order.id)),
    ),
  };
}

// Compara a tela com um snapshot recém-lido do servidor.
export function compareWithServer(
  state: OrdersState,
  server: FetchOrdersResponse,
) {
  const local = new Map(state.data.map((order) => [order.id, order]));
  let missing = 0;
  let outdated = 0;

  for (const order of server.data) {
    const mine = local.get(order.id);
    if (mine) {
      if (mine.version < order.version) outdated++;
    } else if (!state.finishedIds.has(order.id)) {
      missing++;
    }
  }

  // Ativo aqui e ausente lá: o servidor já finalizou. Os mais novos que o
  // snapshot ficam de fora (o id é uuidv7, então cresce com o tempo).
  const serverIds = new Set(server.data.map((order) => order.id));
  const newest = server.data[0]?.id;
  for (const order of state.data) {
    if (isFinished(order) || serverIds.has(order.id)) continue;
    if (!newest || order.id < newest) outdated++;
  }

  return { missing, outdated };
}
