import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { normalizeOrderNumber } from '../domain/order-number.js';
import {
  countablePieces,
  hasPendingQuote,
  type OrderArea,
  type OrderPriority,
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

/** Lo que Camila escribe al crear una orden a mano. El área es obligatoria y no tiene valor por defecto. */
export interface CreateOrderInput {
  number: string;
  client: string;
  area: OrderArea;
  priority?: OrderPriority;
  procedures: { workType: string; pieces: number }[];
}

const clean = (text: string) => text.trim().replace(/\s+/g, ' ');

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
  constructor(
    private readonly orders: OrderRepository,
    /** Reloj inyectable: las pruebas fijan la hora. */
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Camila crea una orden a mano (p. ej. las de clínica). Número de 5 dígitos único; todos los procedimientos
   * nacen autorizados (la marca de cotización la decide Camila después). La unicidad la decide la base de datos.
   */
  async create(input: CreateOrderInput): Promise<OrderView> {
    const number = normalizeOrderNumber(input.number);
    if (number === null) {
      throw new BusinessRuleViolation(
        'El número de orden debe tener de 1 a 5 dígitos.',
        'ORDER_NUMBER_INVALID',
      );
    }
    const created = await this.orders.create({
      number,
      client: clean(input.client),
      area: input.area,
      priority: input.priority ?? 'NORMAL',
      receivedAt: this.now(),
      procedures: input.procedures.map((p) => ({
        workType: clean(p.workType),
        pieces: p.pieces,
      })),
    });
    return toView(created);
  }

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
