import { useQueryClient } from "@tanstack/react-query";
import { useLiveOrders, type ConnectionStatus } from "./hooks/use-live-orders";
import {
  fetchOrders,
  type FetchOrdersResponse,
  type Order,
} from "./http/fetch-orders";
import { memo } from "react";

const STATUS_UI: Record<
  ConnectionStatus,
  { label: string; className: string }
> = {
  connecting: { label: "Connecting…", className: "bg-slate-400" },
  connected: { label: "Live", className: "bg-emerald-400" },
  reconnecting: { label: "Reconnecting…", className: "bg-amber-400" },
  disconnected: {
    label: "Connection lost, retrying…",
    className: "bg-red-500",
  },
};

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const { label, className } = STATUS_UI[status];

  return (
    <div
      role="status"
      className="flex items-center gap-2 text-sm text-slate-300"
    >
      <span className={`size-2 rounded-full ${className}`} />
      {label}
    </div>
  );
}

const OrderRow = memo(function OrderRow({ order }: { order: Order }) {
  return (
    <tr className="border-b border-slate-800 p-4 last:border-none hover:bg-slate-800">
      <td className="px-4 py-1.5 text-center">{order.title}</td>
      <td className="px-4 py-1.5 text-center">{order.description}</td>
      <td className="px-4 py-1.5 text-center">{order.customer}</td>
      <td className="px-4 py-1.5 text-center">{order.status}</td>
    </tr>
  );
});

export function Home() {
  const queryClient = useQueryClient();
  const { data: orders = [], isLoading, isError, status } = useLiveOrders();

  async function verify() {
    const { data: server } = await fetchOrders();
    const local = queryClient.getQueryData<FetchOrdersResponse>(["orders"]) ?? {
      data: [],
      lastSeq: 0,
    };

    const localById = new Map(local.data.map((o) => [o.id, o]));
    let missing = 0;
    let stale = 0;

    for (const order of server) {
      const mine = localById.get(order.id);
      if (!mine) missing++;
      else if (mine.version < order.version) stale++;
    }

    console.log(`Missing in screen: ${missing} | outdated: ${stale}`);
  }

  if (isLoading) return <p>Loading...</p>;
  if (isError) return <p>Failed to load orders</p>;

  return (
    <main className="min-h-screen bg-slate-950 p-10">
      <div className="mx-auto w-6/12 space-y-4 rounded-lg border border-slate-700 p-6 text-slate-50">
        <ConnectionBadge status={status} />

        <button
          className="w-full rounded-lg bg-slate-500 p-2 text-slate-900 hover:cursor-pointer"
          onClick={verify}
        >
          Verify
        </button>

        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="px-4 py-2">Order</th>
              <th className="px-4 py-2">Description</th>
              <th className="px-4 py-2">Customer</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <OrderRow key={order.id} order={order} />
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
