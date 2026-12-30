import { fetchOrders } from "@/http/fetch-orders";
import {
  fetchOrderEvents,
  MAX_GAP,
  type OrderEvent,
} from "@/http/fetch-order-events";
import {
  applyEvents,
  isFinished,
  removeFinished,
  toOrdersState,
  type OrdersState,
} from "@/lib/orders-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const ALERT_AFTER_FAILURES = 3;
const BASE_MS = 2000; // 2s
const MAX_MS = 15000; // 15s
const WATCHDOG_MS = 25000; // 25s
const FLUSH_MS = 50;
const FINISHED_VISIBLE_MS = 5000; // 5s

const ORDER_EVENTS = ["order_created", "status_changed", "order_updated"];

export type ConnectionStatus =
  | "connecting" // primeira conexão
  | "connected"
  | "reconnecting" // caiu, tentando em silêncio
  | "disconnected"; // várias falhas seguidas (ou sem rede), ainda tentando

function createEventSource(
  lastSeq: number,
  onEvent: (event: OrderEvent) => void,
  onStatus: (status: ConnectionStatus) => void,
  onResync: () => Promise<number>,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pingWatchdog: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let connected = false;
  let source: EventSource;
  let stopped = false;
  let resyncing = false;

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

  function retryLater() {
    const limit = Math.min(BASE_MS * 2 ** (failures - 1), MAX_MS);
    timer = setTimeout(connect, limit / 2 + Math.random() * (limit / 2));
  }

  function resetWatchdog() {
    clearTimeout(pingWatchdog);

    pingWatchdog = setTimeout(() => {
      fail();
      restart();
    }, WATCHDOG_MS);
  }

  function resume() {
    if (stopped || resyncing) return;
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

      for (const event of events) onEvent(event);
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

    onEvent({
      seq,
      type: e.type as OrderEvent["type"],
      order: JSON.parse(e.data),
    });
  }

  function handlePing(e: MessageEvent) {
    resetWatchdog();

    const { lastSeq }: { lastSeq: number | null } = JSON.parse(e.data);
    if (lastSeq === null || lastSeq <= internalLastSeq) return;

    const previous = internalLastSeq;
    internalLastSeq = lastSeq;

    void fillGap(previous, lastSeq + 1);
  }

  // O atraso passou do limite de replay da API: busca a lista inteira e segue
  // dela. Se falhar, reconecta com o cursor antigo e a API pede de novo.
  async function handleResync() {
    resyncing = true;
    clearTimeout(pingWatchdog);
    source.close();

    try {
      const seq = await onResync();
      if (stopped) return;

      internalLastSeq = seq;
      restart();
    } catch (error) {
      if (stopped) return;

      console.error("Falha ao buscar a lista de novo", error);
      fail();
      retryLater();
    } finally {
      resyncing = false;
    }
  }

  function connect() {
    source = new EventSource(`/api/events?since=${internalLastSeq}`);

    source.addEventListener("ping", handlePing);
    source.addEventListener("resync", handleResync);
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

        retryLater();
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
    queryFn: async () => toOrdersState(await fetchOrders()),
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!isSuccess) return;

    let pending: OrderEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const removalTimers = new Set<ReturnType<typeof setTimeout>>();

    function update(change: (state: OrdersState) => OrdersState) {
      queryClient.setQueryData<OrdersState>(
        ["orders"],
        (prev) => prev && change(prev),
      );
    }

    function flush() {
      clearTimeout(flushTimer);
      flushTimer = undefined;

      const batch = pending;
      pending = [];
      if (batch.length === 0) return;

      update((state) => applyEvents(state, batch));

      const finishedIds = new Set(
        batch.filter((e) => isFinished(e.order)).map((e) => e.order.id),
      );
      if (finishedIds.size === 0) return;

      const removal = setTimeout(() => {
        removalTimers.delete(removal);
        update((state) => removeFinished(state, finishedIds));
      }, FINISHED_VISIBLE_MS);
      removalTimers.add(removal);
    }

    function apply(event: OrderEvent) {
      pending.push(event);
      flushTimer ??= setTimeout(flush, FLUSH_MS);
    }

    async function resync() {
      const snapshot = await fetchOrders();
      queryClient.setQueryData(["orders"], toOrdersState(snapshot));
      return snapshot.lastSeq;
    }

    const source = createEventSource(result.lastSeq, apply, setStatus, resync);

    return () => {
      source.clear();
      flush();
      removalTimers.forEach(clearTimeout);
      update((state) => removeFinished(state));
    };
  }, [queryClient, isSuccess]);

  return {
    orders: result?.data,
    finished: result?.finished,
    isLoading,
    isError,
    status,
  };
}
