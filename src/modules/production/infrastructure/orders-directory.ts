import { Injectable } from '@nestjs/common';
import {
  describeAnswers,
  OrderAssignment,
  OrderCancellation,
  OrdersLookup,
  type OrderRecord,
} from '../../orders/index.js';
import { OrderDirectory, type OrderSnapshot } from '../application/ports.js';

const toSnapshot = (o: OrderRecord): OrderSnapshot => ({
  id: o.id,
  number: o.number,
  client: o.client,
  area: o.area,
  priority: o.priority,
  receivedAt: o.receivedAt,
  missingInfo: o.missingInfo,
  cancelled: o.cancellation !== null,
  technicianId: o.technicianId,
  procedures: o.procedures.map((p) => ({
    id: p.id,
    workType: p.workType,
    pieces: p.pieces,
    teeth: p.teeth,
    color: p.color,
    details: describeAnswers(p.answers),
    edit: p.edit,
    authorization: p.authorization,
  })),
});

/** Adaptador: consulta órdenes por la API pública del módulo orders (no toca sus tablas). */
@Injectable()
export class OrdersDirectory extends OrderDirectory {
  constructor(
    private readonly orders: OrdersLookup,
    private readonly cancellation: OrderCancellation,
    private readonly assignment: OrderAssignment,
  ) {
    super();
  }

  async listAll() {
    return (await this.orders.listAll()).map(toSnapshot);
  }

  async get(orderId: string) {
    const order = await this.orders.findById(orderId);
    return order ? toSnapshot(order) : null;
  }

  async assignTechnician(orderId: string, technicianId: string) {
    await this.assignment.assignTechnician(orderId, technicianId);
  }

  async cancel(orderId: string, reason: string, changedById: string) {
    await this.cancellation.cancel(orderId, reason, changedById);
  }
}
