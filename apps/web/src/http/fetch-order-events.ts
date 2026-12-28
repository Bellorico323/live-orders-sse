import type { Order } from "./fetch-orders";

export interface OrderEvent {
  seq: number;
  type: "order_created" | "status_changed" | "order_updated";
  order: Order;
}

// Mesmo teto do MAX_RANGE da API.
export const MAX_GAP = 1000;

// Eventos do log com after < seq < before. Um seq ausente na resposta
// não existe no log (rollback), então o buraco está resolvido.
export async function fetchOrderEvents(after: number, before: number) {
  const res = await fetch(`/api/events/range?after=${after}&before=${before}`);
  if (!res.ok) throw new Error(`Falha ao buscar eventos: ${res.status}`);

  const body: { data: OrderEvent[] } = await res.json();

  return body.data;
}
