import type { ConnectionStatus } from "@/hooks/use-live-orders";

const STATUS_UI: Record<
  ConnectionStatus,
  { label: string; className: string }
> = {
  connecting: { label: "Connecting…", className: "bg-muted" },
  connected: { label: "Live", className: "bg-delivered" },
  reconnecting: { label: "Reconnecting…", className: "bg-pending" },
  disconnected: {
    label: "Connection lost, retrying…",
    className: "bg-canceled",
  },
};

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const { label, className } = STATUS_UI[status];

  return (
    <div role="status" className="flex items-center gap-2">
      <span className={`size-2.5 rounded-full ${className}`} />
      {label}
    </div>
  );
}
