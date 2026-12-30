import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useLayoutEffect, useRef, useState } from "react";
import type { Order } from "@/http/fetch-orders";
import { ORDER_STATUS } from "./order-status";

const ROW_HEIGHT = 44;

const OrderRow = memo(function OrderRow({
  order,
  position,
}: {
  order: Order;
  position: number;
}) {
  const [firstVersion] = useState(order.version);
  const changed = order.version !== firstVersion;
  const status = ORDER_STATUS[order.status];

  // A key pela version recria a linha a cada mudança e reinicia a animação.
  return (
    <tr
      key={order.version}
      aria-rowindex={position}
      style={{ height: ROW_HEIGHT }}
      className={`border-b border-line/60 hover:bg-panel ${changed ? "motion-safe:animate-changed" : ""}`}
    >
      <td className="truncate px-4 font-medium" title={order.title}>
        {order.title}
      </td>
      <td
        className="hidden truncate px-4 text-muted md:table-cell"
        title={order.description}
      >
        {order.description}
      </td>
      <td className="truncate px-4" title={order.customer}>
        {order.customer}
      </td>
      <td className={`px-4 font-medium ${status.text}`}>
        <span className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${status.dot}`} />
          {status.label}
        </span>
      </td>
    </tr>
  );
});

function Spacer({ height }: { height: number }) {
  if (height <= 0) return null;

  return (
    <tr aria-hidden="true">
      <td style={{ height, padding: 0 }} />
    </tr>
  );
}

export function OrdersTable({ orders }: { orders: Order[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousOrders = useRef(orders);

  const virtualizer = useVirtualizer({
    count: orders.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => orders[index]!.id,
    overscan: 10,
  });

  // Pedidos entram no topo e os finalizados saem do meio. Quem rolou para baixo
  // continua vendo as mesmas linhas: a primeira visível serve de âncora.
  useLayoutEffect(() => {
    const previous = previousOrders.current;
    previousOrders.current = orders;

    const element = scrollRef.current;
    if (!element || element.scrollTop === 0 || previous === orders) return;

    const positions = new Map(orders.map((order, index) => [order.id, index]));
    const top = Math.floor(element.scrollTop / ROW_HEIGHT);

    for (let index = top; index < previous.length; index++) {
      const position = positions.get(previous[index]!.id);
      if (position === undefined) continue;

      const moved = position - index;
      if (moved !== 0) element.scrollTop += moved * ROW_HEIGHT;
      return;
    }
  }, [orders]);

  const items = virtualizer.getVirtualItems();
  const before = items[0]?.start ?? 0;
  const after = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="region"
      aria-label="Orders"
      className="min-h-0 flex-1 overflow-auto border-t border-line [overflow-anchor:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-shipped"
    >
      <table
        aria-rowcount={orders.length + 1}
        className="w-full table-fixed text-left"
      >
        <thead className="sticky top-0 z-10 bg-ground text-muted shadow-[0_1px_0_var(--color-line)]">
          <tr aria-rowindex={1} className="h-11">
            <th className="px-4 font-medium">Order</th>
            <th className="hidden px-4 font-medium md:table-cell">
              Description
            </th>
            <th className="w-28 px-4 font-medium md:w-1/4">Customer</th>
            <th className="w-36 px-4 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          <Spacer height={before} />
          {items.map((item) => (
            <OrderRow
              key={item.key}
              order={orders[item.index]!}
              position={item.index + 2}
            />
          ))}
          <Spacer height={after} />
        </tbody>
      </table>
    </div>
  );
}
