import type { Order } from "@/http/fetch-orders";

export const ORDER_STATUS: Record<
  Order["status"],
  { label: string; dot: string; text: string }
> = {
  pending: { label: "Pending", dot: "bg-pending", text: "text-pending" },
  shipped: { label: "Shipped", dot: "bg-shipped", text: "text-shipped" },
  delivered: {
    label: "Delivered",
    dot: "bg-delivered",
    text: "text-delivered",
  },
  canceled: { label: "Canceled", dot: "bg-canceled", text: "text-canceled" },
};
