import { fetchOrders, type Order } from "@/http/fetch-orders";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

function upsert(orders: Order[] | undefined, order: Order): Order[] {
  const list = orders ?? [];
  const exists = list.some((o) => o.id === order.id);
  return exists
    ? list.map((o) => (o.id === order.id ? order : o))
    : [order, ...list];
}

export function useLiveOrders() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["orders"],
    queryFn: fetchOrders,
  });

  useEffect(() => {
    const source = new EventSource("/api/events");

    const apply = (e: MessageEvent) => {
      const order: Order = JSON.parse(e.data);
      queryClient.setQueryData<Order[]>(["orders"], (prev) =>
        upsert(prev, order),
      );
    };

    source.addEventListener("order_created", apply);
    source.addEventListener("status_changed", apply);
    source.addEventListener("order_updated", apply);

    source.onopen = () => console.log("SSE connected");
    source.onerror = () => console.log("SSE failed, reconnecting...");

    return () => source.close();
  }, [queryClient]);

  return query;
}
