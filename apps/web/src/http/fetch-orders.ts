export type Order = {
  id: string;
  title: string;
  description: string;
  customer: string;
  status: "pending" | "shipped" | "delivered" | "canceled";
  version: number;
  createdAt: string;
  updatedAt: string | null;
};

export interface FetchOrdersResponse {
  data: Order[]; // só os ativos
  finished: { delivered: number; canceled: number };
  lastSeq: number;
}

export async function fetchOrders() {
  const res = await fetch("/api/orders", { method: "GET" });
  if (!res.ok) throw new Error(`Falha ao carregar pedidos: ${res.status}`);

  const body: FetchOrdersResponse = await res.json();

  return body;
}
