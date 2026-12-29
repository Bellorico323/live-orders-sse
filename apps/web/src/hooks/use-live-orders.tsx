import {
  fetchOrders,
  type FetchOrdersResponse,
  type Order,
} from "@/http/fetch-orders";
import { fetchOrderEvents, MAX_GAP } from "@/http/fetch-order-events";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const ALERT_AFTER_FAILURES = 3;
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

const ORDER_EVENTS = ["order_created", "status_changed", "order_updated"];

export type ConnectionStatus =
  | "connecting" // primeira conexão
  | "connected"
  | "reconnecting" // caiu, tentando em silêncio
  | "disconnected"; // várias falhas seguidas (ou sem rede), ainda tentando

function createEventSource(
  lastSeq: number,
  onOrder: (order: Order) => void,
  onStatus: (status: ConnectionStatus) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pingWatchdog: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let connected = false;
  let source: EventSource;
  let stopped = false;

  let internalLastSeq = lastSeq;

  function restart() {
    clearTimeout(timer);
    clearTimeout(pingWatchdog);
    source.close();
    connect();
  }

  function fail() {
    connected = false;
    failures++;
    const alert = failures >= ALERT_AFTER_FAILURES || !navigator.onLine;
    onStatus(alert ? "disconnected" : "reconnecting");
  }

  function resetWatchdog() {
    clearTimeout(pingWatchdog);

    pingWatchdog = setTimeout(() => {
      fail();
      restart();
    }, WATCHDOG_MS);
  }

  function resume() {
    if (stopped) return;
    failures = 0;
    restart();
  }

  function handleOnline() {
    resume();
  }

  function handleOffline() {
    connected = false;
    onStatus("disconnected");
  }

  function handleVisibility() {
    if (document.visibilityState === "visible" && !connected) resume();
  }

  async function fillGap(after: number, before: number) {
    const missing = before - after - 1;

    if (missing > MAX_GAP) {
      console.warn(`Gap ${after}→${before} grande demais, refazendo replay`);
      internalLastSeq = Math.min(internalLastSeq, after);
      restart();
      return;
    }

    try {
      const events = await fetchOrderEvents(after, before);
      if (stopped) return;

      for (const event of events) onOrder(event.order);
      console.warn(
        `Gap ${after}→${before}: ${events.length} recuperado(s), ${missing - events.length} rollback(s)`,
      );
    } catch (error) {
      if (stopped) return;

      console.error(`Gap ${after}→${before} falhou, refazendo replay`, error);
      internalLastSeq = Math.min(internalLastSeq, after);
      restart();
    }
  }

  function handleOrderEvent(e: MessageEvent) {
    resetWatchdog();

    const seq = Number(e.lastEventId);

    const previous = internalLastSeq;
    internalLastSeq = Math.max(internalLastSeq, seq);

    if (seq > previous + 1) void fillGap(previous, seq);

    onOrder(JSON.parse(e.data));
  }

  function handlePing(e: MessageEvent) {
    resetWatchdog();

    const { lastSeq }: { lastSeq: number | null } = JSON.parse(e.data);
    if (lastSeq === null || lastSeq <= internalLastSeq) return;

    const previous = internalLastSeq;
    internalLastSeq = lastSeq;

    void fillGap(previous, lastSeq + 1);
  }

  function connect() {
    source = new EventSource(`/api/events?since=${internalLastSeq}`);

    source.addEventListener("ping", handlePing);
    for (const type of ORDER_EVENTS) {
      source.addEventListener(type, handleOrderEvent);
    }

    source.onopen = () => {
      resetWatchdog();
      failures = 0;
      connected = true;
      onStatus("connected");
      console.log("SSE connected");
    };

    source.onerror = () => {
      if (source.readyState === EventSource.CONNECTING) {
        if (connected) fail();
        return;
      }

      if (source.readyState === EventSource.CLOSED) {
        clearTimeout(pingWatchdog);
        source.close();
        fail();

        const limit = Math.min(BASE_MS * 2 ** (failures - 1), MAX_MS);
        timer = setTimeout(connect, limit / 2 + Math.random() * (limit / 2));
      }
    };
    resetWatchdog();
  }

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);

  connect();

  return {
    clear: () => {
      stopped = true;
      clearTimeout(pingWatchdog);
      clearTimeout(timer);
      source.close();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    },
  };
}

export function useLiveOrders() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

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

  function apply(order: Order) {
    queryClient.setQueryData<FetchOrdersResponse>(["orders"], (prev) => {
      if (!prev) return prev;

      const orders = upsert(prev?.data, order);
      return { data: orders, lastSeq: prev?.lastSeq ?? 0 };
    });
  }

  useEffect(() => {
    if (!isSuccess) return;

    const source = createEventSource(result.lastSeq, apply, setStatus);

    return () => source.clear();
  }, [queryClient, isSuccess]);

  return { data: result?.data, isLoading, isError, status };
}
