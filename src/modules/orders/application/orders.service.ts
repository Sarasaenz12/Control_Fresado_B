import { NotFound } from '../../../common/errors/domain-error.js';
import {
  countablePieces,
  hasPendingQuote,
  type OrderRecord,
  type ProcedureRecord,
} from '../domain/order.js';
import { OrderRepository, type OrderFilter } from './order-repository.js';

/** Lo único que sale por la API de una orden. */
export interface OrderView {
  id: string;
  number: string;
  client: string;
  area: OrderRecord['area'];
  priority: OrderRecord['priority'];
  /** Informativo; null = no informado. */
  paymentStatus: OrderRecord['paymentStatus'];
  /** Instante de recepción (ISO 8601, UTC). */
  receivedAt: string;
  procedures: ProcedureRecord[];
  /** Piezas que cuentan (sin los procedimientos rechazados). */
  countablePieces: number;
  /** Algún procedimiento espera cotización; los demás pueden avanzar. */
  pendingQuote: boolean;
}

export interface OrderListView {
  items: OrderView[];
  total: number;
}

const toView = (o: OrderRecord): OrderView => ({
  id: o.id,
  number: o.number,
  client: o.client,
  area: o.area,
  priority: o.priority,
  paymentStatus: o.paymentStatus,
  receivedAt: o.receivedAt.toISOString(),
  procedures: o.procedures.map((p) => ({ ...p })),
  countablePieces: countablePieces(o.procedures),
  pendingQuote: hasPendingQuote(o.procedures),
});

export class OrdersService {
  constructor(private readonly orders: OrderRepository) {}

  async list(filter: OrderFilter): Promise<OrderListView> {
    const { items, total } = await this.orders.list(filter);
    return { items: items.map(toView), total };
  }

  async get(id: string): Promise<OrderView> {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return toView(order);
  }
}
