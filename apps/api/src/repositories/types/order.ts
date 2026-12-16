export type OrderStatus = "pending" | "shipped" | "delivered" | "canceled";

export interface Order {
  id: string;
  title: string;
  description: string;
  customer: string;
  status: OrderStatus;
  version: number;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface OrderItem {
  id: string;
  orderId: string;
  name: string;
  valueInCents: number;
  createdAt: Date;
}

export interface OrderWithItems extends Order {
  items: OrderItem[];
}

export interface CreateOrderInput {
  title: string;
  description: string;
  customer: string;
  items: { name: string; valueInCents: number }[];
}

export interface UpdateOrderInput {
  title?: string;
  description?: string;
  customer?: string;
}
