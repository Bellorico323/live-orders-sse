import {
  fetchOrders,
  type FetchOrdersResponse,
  type Order,
} from "@/http/fetch-orders";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

const MAX_RETRIES = 5;
const BASE_MS = 2000; // 2s
const MAX_MS = 15000; // 15s
const WATCHDOG_MS = 25000; // 25s

function upsert(orders: Order[] | undefined, order: Order): Order[] {
  const list = orders ?? [];
  const exists = list.some((o) => o.id === order.id);
  if (exists) {
    return list.map((o) => {
      if (o.id === order.id) {
        if (o.version < order.version) return order;
        return o;
      }
      return o;
    });
  }

  return [order, ...list];
}

function createEventSource(
  lastSeq: number,
  onEvent: (e: MessageEvent) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pingWatchdog: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let source: EventSource;

  let internalLastSeq = lastSeq;

  function resetWatchdog() {
    clearTimeout(pingWatchdog);

    pingWatchdog = setTimeout(() => {
      source.close();
      connect();
    }, WATCHDOG_MS);
  }

  function connect() {
    source = new EventSource(`/api/events?since=${internalLastSeq}`);

    source.addEventListener("ping", () => {
      resetWatchdog();
    });

    source.addEventListener("order_created", (e) => {
      internalLastSeq = Number(e.lastEventId);
      onEvent(e);

      resetWatchdog();
    });
    source.addEventListener("status_changed", (e) => {
      internalLastSeq = Number(e.lastEventId);
      onEvent(e);

      resetWatchdog();
    });
    source.addEventListener("order_updated", (e) => {
      internalLastSeq = Number(e.lastEventId);
      onEvent(e);

      resetWatchdog();
    });

    source.onopen = () => {
      resetWatchdog();
      retries = 0;
      console.log("SSE connected");
    };

    source.onerror = () => {
      if (source.readyState === EventSource.CONNECTING) return;

      if (source.readyState === EventSource.CLOSED) {
        clearTimeout(pingWatchdog);
        source.close();
        if (retries >= MAX_RETRIES) return;

        const limit = Math.min(BASE_MS * 2 ** retries, MAX_MS);
        retries++;
        timer = setTimeout(connect, limit / 2 + Math.random() * (limit / 2));
      }
    };
    resetWatchdog();
  }

  connect();

  return {
    clear: () => {
      clearTimeout(pingWatchdog);
      clearTimeout(timer);
      source.close();
    },
  };
}

export function useLiveOrders() {
  const queryClient = useQueryClient();

  const {
    data: result,
    isSuccess,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["orders"],
    queryFn: fetchOrders,
    staleTime: Infinity,
  });

  function apply(e: MessageEvent) {
    const order: Order = JSON.parse(e.data);
    queryClient.setQueryData<FetchOrdersResponse>(["orders"], (prev) => {
      const orders = upsert(prev?.data, order);
      return { data: orders, lastSeq: prev?.lastSeq ?? 0 };
    });
  }

  useEffect(() => {
    if (!isSuccess) return;

    const source = createEventSource(result.lastSeq, apply);

    return () => source.clear();
  }, [queryClient, isSuccess]);

  return { data: result?.data, isLoading, isError };
}
