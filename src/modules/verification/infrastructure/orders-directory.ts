import { Injectable } from '@nestjs/common';
import { OrdersLookup } from '../../orders/index.js';
import { OrderDirectory } from '../application/directories.js';

/** Adaptador: consulta órdenes por la API pública del módulo orders (no toca sus tablas). */
@Injectable()
export class OrdersDirectory extends OrderDirectory {
  constructor(private readonly orders: OrdersLookup) {
    super();
  }

  async get(orderId: string) {
    const order = await this.orders.findById(orderId);
    return order
      ? {
          id: order.id,
          number: order.number,
          client: order.client,
          area: order.area,
          procedures: order.procedures.map((p) => ({
            id: p.id,
            workType: p.workType,
            pieces: p.pieces,
            authorization: p.authorization,
          })),
        }
      : null;
  }

  async find(orderId: string, procedureId: string) {
    const order = await this.orders.findById(orderId);
    if (!order) return null;
    const procedure = order.procedures.find((p) => p.id === procedureId);
    return {
      orderId: order.id,
      orderArea: order.area,
      procedure: procedure
        ? { id: procedure.id, authorization: procedure.authorization }
        : null,
    };
  }
}
