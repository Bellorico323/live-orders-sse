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

export async function fetchOrders() {
  const res = await fetch("api/orders", { method: "GET" });
  if (!res.ok) throw new Error(`Falha aao carregar pedidos: ${res.status}`);

  const body: { data: Order[] } = await res.json();

  return body.data;
}
