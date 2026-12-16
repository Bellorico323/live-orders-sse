import type { OrdersRepository } from "@/repositories/orders-repository";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/services/errors/order-errors";
import type {
  OrderStatus,
  OrderWithItems,
  Order,
  UpdateOrderInput,
  CreateOrderInput,
} from "@/repositories/types/order";

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["shipped", "canceled"],
  shipped: ["delivered"],
  delivered: [],
  canceled: [],
};

export class OrdersService {
  constructor(private ordersRepository: OrdersRepository) {}

  list(): Promise<Order[]> {
    return this.ordersRepository.getMany();
  }

  async getById(id: string): Promise<OrderWithItems> {
    const order = await this.ordersRepository.getOrderById(id);
    if (!order) throw new NotFoundError("Pedido não encontrado");
    return order;
  }

  create(data: CreateOrderInput): Promise<OrderWithItems> {
    if (data.items.length === 0) {
      throw new ValidationError("O pedido precisa ter pelo menos um item");
    }
    return this.ordersRepository.create(data);
  }

  async update(id: string, data: UpdateOrderInput): Promise<Order> {
    const hasChanges = Object.values(data).some((value) => value !== undefined);
    if (!hasChanges) {
      throw new ValidationError("Nenhum campo para atualizar");
    }

    const order = await this.ordersRepository.update(id, data);
    if (!order) throw new NotFoundError("Pedido não encontrado");
    return order;
  }

  async changeStatus(id: string, to: OrderStatus): Promise<Order> {
    const order = await this.getById(id);

    if (!TRANSITIONS[order.status].includes(to)) {
      throw new ConflictError(`Transição inválida: ${order.status} → ${to}`);
    }

    const updated = await this.ordersRepository.updateStatus(
      id,
      order.status,
      to,
    );
    if (!updated) {
      throw new ConflictError(
        "O pedido foi alterado por outra requisição. Tente novamente.",
      );
    }

    return updated;
  }
}
