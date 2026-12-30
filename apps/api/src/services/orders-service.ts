import { env } from "@/env";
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
  OrdersSnapshot,
} from "@/repositories/types/order";
import type { EventHandler } from "../events/contracts/EventHandler";
import type { OrderEvent } from "@/repositories/types/order-event";
import type { SQL } from "bun";
import type { OrderEventsRepository } from "@/repositories/order-events-repository";

export const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["shipped", "canceled"],
  shipped: ["delivered"],
  delivered: [],
  canceled: [],
};

export class OrdersService {
  constructor(
    private db: SQL,
    private ordersRepository: OrdersRepository,
    private orderEventsRepository: OrderEventsRepository,
    private eventHandler: EventHandler,
  ) {}

  async list(): Promise<OrdersSnapshot> {
    const result = await this.db.begin(
      "isolation level repeatable read",
      async (tx) => {
        const data = await this.ordersRepository.getActive(tx);
        const finished = await this.ordersRepository.countFinished(tx);
        const lastSeq = await this.orderEventsRepository.lastSeq(tx);

        return { data, finished, lastSeq };
      },
    );

    return result;
  }

  async getById(id: string): Promise<OrderWithItems> {
    const order = await this.ordersRepository.getOrderById(id);
    if (!order) throw new NotFoundError("Pedido não encontrado");
    return order;
  }

  async create(data: CreateOrderInput): Promise<OrderWithItems> {
    if (data.items.length === 0) {
      throw new ValidationError("O pedido precisa ter pelo menos um item");
    }

    const { order, orderEvent } = await this.db.begin(async (tx) => {
      const order = await this.ordersRepository.create(tx, data);

      // O evento carrega só o snapshot do pedido (Order), sem itens: o mesmo
      // formato em todo tipo de evento. Precisa tirar na mão, porque o TS aceita
      // OrderWithItems onde se espera Order e os items iriam junto no JSON.
      const { items: _items, ...snapshot } = order;
      const orderEvent = await this.orderEventsRepository.append(
        tx,
        "order_created",
        snapshot,
      );

      return { order, orderEvent };
    });

    // Publica o que foi gravado no log (orderEvent.order), não uma cópia:
    // assim o aviso ao vivo e o replay nunca divergem.
    await this.publish(orderEvent);

    return order;
  }

  async update(id: string, data: UpdateOrderInput): Promise<Order> {
    const hasChanges = Object.values(data).some((value) => value !== undefined);
    if (!hasChanges) {
      throw new ValidationError("Nenhum campo para atualizar");
    }

    const { order, orderEvent } = await this.db.begin(async (tx) => {
      const order = await this.ordersRepository.update(tx, id, data);

      if (!order) {
        throw new NotFoundError("Pedido não encontrado");
      }

      const orderEvent = await this.orderEventsRepository.append(
        tx,
        "order_updated",
        order,
      );

      return { order, orderEvent };
    });

    await this.publish(orderEvent);

    return order;
  }

  async changeStatus(id: string, to: OrderStatus): Promise<Order> {
    const order = await this.getById(id);

    if (!TRANSITIONS[order.status].includes(to)) {
      throw new ConflictError(`Transição inválida: ${order.status} → ${to}`);
    }

    const { updated, orderEvent } = await this.db.begin(async (tx) => {
      const updated = await this.ordersRepository.updateStatus(
        tx,
        id,
        order.status,
        to,
      );
      if (!updated) {
        throw new ConflictError(
          "O pedido foi alterado por outra requisição. Tente novamente.",
        );
      }

      const orderEvent = await this.orderEventsRepository.append(
        tx,
        "status_changed",
        updated,
      );

      return { updated, orderEvent };
    });

    await this.publish(orderEvent);

    return updated;
  }

  // O aviso é best-effort: a escrita já aconteceu, então uma falha aqui
  // é logada e não pode virar 500 nem rejeição sem tratamento.
  private async publish(event: OrderEvent) {
    // Simula NOTIFY perdido: o evento está no log, mas ninguém recebe.
    if (env.DROP_RATE > 0 && Math.random() < env.DROP_RATE) {
      console.warn(`[chaos] NOTIFY descartado: seq ${event.seq}`);
      return;
    }

    try {
      await this.eventHandler.publish(event);
    } catch (error) {
      console.error(
        `Falha ao publicar ${event.type} (order ${event.order.id}):`,
        error,
      );
    }
  }
}
