import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { OrderRecord, ProcedureRecord } from '../domain/order.js';
import type { OrdersLookup } from './orders-lookup.js';

/** La orden, si se puede cambiar: existe y no está cancelada. */
export async function editableOrder(
  orders: Pick<OrdersLookup, 'findById'>,
  orderId: string,
): Promise<OrderRecord> {
  const order = await orders.findById(orderId);
  if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
  if (order.cancellation) {
    throw new BusinessRuleViolation(
      'La orden está cancelada: reábrela para cambiarla.',
      'ORDER_CANCELLED',
    );
  }
  return order;
}

export function workOf(
  order: OrderRecord,
  procedureId: string,
): ProcedureRecord {
  const work = order.procedures.find((p) => p.id === procedureId);
  if (!work) {
    throw new NotFound(
      'El procedimiento no existe en esa orden.',
      'PROCEDURE_NOT_FOUND',
    );
  }
  return work;
}
