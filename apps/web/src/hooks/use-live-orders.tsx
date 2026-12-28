import {
  fetchOrders,
  type FetchOrdersResponse,
  type Order,
} from "@/http/fetch-orders";
import { fetchOrderEvents, MAX_GAP } from "@/http/fetch-order-events";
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

const ORDER_EVENTS = ["order_created", "status_changed", "order_updated"];

function createEventSource(lastSeq: number, onOrder: (order: Order) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pingWatchdog: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let source: EventSource;
  let stopped = false;

  let internalLastSeq = lastSeq;

  // Fecha a conexão atual (e qualquer timer pendente) e abre outra a partir
  // de internalLastSeq. Síncrono, então nunca sobram duas conexões.
  function restart() {
    clearTimeout(timer);
    clearTimeout(pingWatchdog);
    source.close();
    connect();
  }

  function resetWatchdog() {
    clearTimeout(pingWatchdog);

    pingWatchdog = setTimeout(restart, WATCHDOG_MS);
  }

  // Busca no log os seqs entre `after` e `before` que não chegaram pelo SSE.
  // O que não vier não existe (rollback). Se a busca falhar, recua o seq e
  // reconecta: o replay do SSE entrega o buraco de novo.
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

    // Pulou número: aplica este agora e busca os que faltam em paralelo.
    // A ordem não importa para a tela, o upsert só aceita version maior.
    if (seq > internalLastSeq + 1) void fillGap(internalLastSeq, seq);

    // Atrasado (seq <= último) também é aplicado: o upsert descarta se já
    // estiver na tela, e ele pode ser o que um fillGap com falha não trouxe.
    internalLastSeq = Math.max(internalLastSeq, seq);
    onOrder(JSON.parse(e.data));
  }

  function connect() {
    source = new EventSource(`/api/events?since=${internalLastSeq}`);

    source.addEventListener("ping", resetWatchdog);
    for (const type of ORDER_EVENTS) {
      source.addEventListener(type, handleOrderEvent);
    }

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
      stopped = true;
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

  function apply(order: Order) {
    queryClient.setQueryData<FetchOrdersResponse>(["orders"], (prev) => {
      // Sem a lista inicial não há base para aplicar o evento: criar uma
      // lista só com ele deixaria a tela parcial para sempre (staleTime
      // Infinity nunca refaz o fetch). Ignorar mantém o cache como está.
      if (!prev) return prev;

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
