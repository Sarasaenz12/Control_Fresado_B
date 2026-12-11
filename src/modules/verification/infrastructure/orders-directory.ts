import { Injectable } from '@nestjs/common';
import { OrdersLookup } from '../../orders/index.js';
import { OrderDirectory } from '../application/directories.js';

/** Adaptador: consulta órdenes por la API pública del módulo orders (no toca sus tablas). */
@Injectable()
export class OrdersDirectory extends OrderDirectory {
  constructor(private readonly orders: OrdersLookup) {
    super();
  }

  async exists(orderId: string) {
    return (await this.orders.findById(orderId)) !== null;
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
