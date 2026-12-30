import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ConnectionBadge } from "./components/connection-badge";
import { ORDER_STATUS } from "./components/order-status";
import { OrdersTable } from "./components/orders-table";
import { useLiveOrders } from "./hooks/use-live-orders";
import {
  fetchOrders,
  type FetchOrdersResponse,
  type Order,
} from "./http/fetch-orders";
import { compareWithServer, type OrdersState } from "./lib/orders-state";

const STATUSES = Object.keys(ORDER_STATUS) as Order["status"][];

function StatusCounts({
  orders,
  finished,
}: {
  orders: Order[];
  finished: FetchOrdersResponse["finished"];
}) {
  const counts = useMemo(() => {
    const result = { pending: 0, shipped: 0, ...finished };
    for (const { status } of orders) {
      if (status === "pending" || status === "shipped") result[status]++;
    }
    return result;
  }, [orders, finished]);

  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 px-4 pb-4">
      {STATUSES.map((status) => (
        <div key={status} className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${ORDER_STATUS[status].dot}`} />
          <dt className="text-muted">{ORDER_STATUS[status].label}</dt>
          <dd className="font-semibold tabular-nums">
            {counts[status].toLocaleString("en")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function VerifyButton() {
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState("");

  async function verify() {
    setChecking(true);

    try {
      const server = await fetchOrders();
      const state = queryClient.getQueryData<OrdersState>(["orders"]);
      if (!state) return;

      const { missing, outdated } = compareWithServer(state, server);
      setResult(
        missing + outdated === 0
          ? "Matches the server"
          : `${missing} missing, ${outdated} outdated`,
      );
    } catch {
      setResult("Couldn't reach the server. Try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <span role="status" className="text-muted">
        {result}
      </span>
      <button
        className="cursor-pointer rounded-md border border-line bg-panel px-4 py-1.5 font-medium hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-shipped disabled:cursor-default disabled:opacity-60"
        onClick={verify}
        disabled={checking}
      >
        Verify
      </button>
    </div>
  );
}

function Message({ children }: { children: string }) {
  return (
    <main className="grid h-dvh place-items-center p-6 text-lg">
      <p>{children}</p>
    </main>
  );
}

export function Home() {
  const { orders, finished, isLoading, isError, status } = useLiveOrders();

  if (isLoading) return <Message>Loading orders…</Message>;
  if (isError || !orders || !finished) {
    return (
      <Message>
        Couldn't load the orders. Check that the API is running, then reload the
        page.
      </Message>
    );
  }

  return (
    <main className="mx-auto flex h-dvh max-w-6xl flex-col sm:px-6">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-6 pb-4">
        <h1 className="text-3xl font-semibold">Active orders</h1>
        <ConnectionBadge status={status} />
        <div className="ml-auto">
          <VerifyButton />
        </div>
      </header>

      <StatusCounts orders={orders} finished={finished} />

      {orders.length === 0 ? (
        <p className="border-t border-line p-4 text-muted">
          No active orders. New ones appear here as they arrive.
        </p>
      ) : (
        <OrdersTable orders={orders} />
      )}
    </main>
  );
}
