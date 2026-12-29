import { nextOrderNumber } from '../../domain/order-number.js';
import { NO_CHARGE } from '../../domain/order-price.js';
import { Conflict } from '../../../../common/errors/domain-error.js';
import type { Work } from '../../domain/work-edit.js';
import { hasPendingQuote, startingAuthorization } from '../../domain/quote.js';
import type { Charge, OrderRecord, PaymentStatus } from '../../domain/order.js';
import {
  OrderRepository,
  type AreaChangeInput,
  type AuthorizationChangeInput,
  type ClientChangeInput,
  type DiscountChangeInput,
  type NewOrder,
  type NewPlacedOrder,
  type OrderFilter,
  type QuoteChangeInput,
  type StatusChangeInput,
  type TechnicianChangeInput,
  type MissingPriceInput,
  type UnitsChangeInput,
  type WorkEditInput,
} from '../order-repository.js';

/** Repositorio en memoria para las pruebas del servicio. */
export class InMemoryOrders extends OrderRepository {
  /** Rastro de los cambios de autorización. */
  readonly changes: AuthorizationChangeInput[] = [];
  /** Rastro de los cambios de área. */
  readonly areaChanges: AreaChangeInput[] = [];
  /** Rastro de «falta información» y cancelación. */
  readonly statusChanges: StatusChangeInput[] = [];

  constructor(private readonly rows: OrderRecord[] = []) {
    super();
  }

  list(filter: OrderFilter) {
    const client = filter.client?.toLowerCase();
    const matching = this.rows
      .filter(
        (o) =>
          (!filter.area || o.area === filter.area) &&
          (!filter.priority || o.priority === filter.priority) &&
          (!filter.authorization ||
            o.procedures.some(
              (p) => p.authorization === filter.authorization,
            )) &&
          (!filter.quote ||
            (!o.cancellation && hasPendingQuote(o.procedures))) &&
          (!filter.number ||
            o.number.toUpperCase().includes(filter.number.toUpperCase())) &&
          (!filter.ids || filter.ids.includes(o.id)) &&
          (!filter.clientId || o.clientId === filter.clientId) &&
          (!filter.receivedFrom || o.receivedAt >= filter.receivedFrom) &&
          (!filter.receivedBefore || o.receivedAt < filter.receivedBefore) &&
          (!client || o.client.toLowerCase().includes(client)),
      )
      .sort((a, b) =>
        filter.sort === 'urgency'
          ? Number(b.priority === 'PRIME') - Number(a.priority === 'PRIME') ||
            a.receivedAt.getTime() - b.receivedAt.getTime() ||
            a.number.localeCompare(b.number)
          : b.receivedAt.getTime() - a.receivedAt.getTime() ||
            a.number.localeCompare(b.number),
      );
    return Promise.resolve({
      items: matching.slice(filter.offset, filter.offset + filter.limit),
      total: matching.length,
    });
  }

  listAll() {
    return Promise.resolve(
      [...this.rows].sort(
        (a, b) => a.receivedAt.getTime() - b.receivedAt.getTime(),
      ),
    );
  }

  findById(id: string) {
    return Promise.resolve(this.rows.find((o) => o.id === id) ?? null);
  }

  create(order: NewOrder) {
    if (this.rows.some((o) => o.number === order.number)) {
      return Promise.reject(
        new Conflict('Ese número de orden ya existe.', 'ORDER_NUMBER_TAKEN'),
      );
    }
    const created: OrderRecord = {
      id: `order-${this.rows.length + 1}`,
      number: order.number,
      client: order.client,
      clientId: order.clientId ?? null,
      technicianId: order.technicianId ?? null,
      area: order.area,
      priority: order.priority,
      paymentStatus: order.paymentStatus ?? null,
      receivedAt: order.receivedAt,
      missingInfo: null,
      cancellation: null,
      procedures: order.procedures.map((p, i) => ({
        id: `proc-${this.rows.length + 1}-${i + 1}`,
        teeth: null,
        color: null,
        answers: null,
        ...p,
        authorization: startingAuthorization(p.charge),
      })),
    };
    this.rows.push(created);
    return Promise.resolve({ ...created });
  }

  readonly placed = new Map<string, NewPlacedOrder & { id: string }>();

  async place(order: NewPlacedOrder) {
    const sent = this.placed.get(order.requestKey);
    if (sent) return { order: (await this.findById(sent.id))!, isNew: false };
    const last = this.rows
      .filter((o) => o.number.startsWith(order.letter))
      .map((o) => Number(o.number.slice(1)));
    const created = await this.create({
      ...order,
      number: nextOrderNumber(order.letter, Math.max(0, ...last)),
    });
    this.placed.set(order.requestKey, { ...order, id: created.id });
    this.rows.find((o) => o.id === created.id)!.fromCatalog = true;
    return { order: { ...created, fromCatalog: true }, isNew: true };
  }

  changeAuthorization(input: AuthorizationChangeInput) {
    const order = this.rows.find((o) => o.id === input.orderId)!;
    const procedure = order.procedures.find((p) => p.id === input.procedureId)!;
    if (procedure.authorization !== input.from) {
      return Promise.reject(
        new Conflict(
          'La autorización cambió; intenta de nuevo.',
          'AUTHORIZATION_CHANGED',
        ),
      );
    }
    procedure.authorization = input.to;
    this.changes.push(input);
    return Promise.resolve({
      ...order,
      procedures: order.procedures.map((p) => ({ ...p })),
    });
  }

  changeArea(input: AreaChangeInput) {
    const order = this.rows.find((o) => o.id === input.orderId)!;
    if (order.area !== input.from) {
      return Promise.reject(
        new Conflict('El área cambió; intenta de nuevo.', 'AREA_CHANGED'),
      );
    }
    order.area = input.to;
    this.areaChanges.push(input);
    return Promise.resolve({
      ...order,
      procedures: order.procedures.map((p) => ({ ...p })),
    });
  }

  changeClient({ orderId, from, to }: ClientChangeInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    if (order.clientId !== from.clientId) {
      return Promise.reject(
        new Conflict('El cliente cambió.', 'ORDER_CLIENT_CHANGED'),
      );
    }
    Object.assign(order, to);
    return Promise.resolve({ ...order });
  }

  changeTechnician({ orderId, from, to }: TechnicianChangeInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    if (order.technicianId !== from) {
      return Promise.reject(
        new Conflict('El técnico cambió.', 'ORDER_TECHNICIAN_CHANGED'),
      );
    }
    order.technicianId = to;
    return Promise.resolve({ ...order });
  }

  addWork(orderId: string, work: Work, charge: Charge) {
    const order = this.rows.find((o) => o.id === orderId)!;
    order.procedures.push({
      id: `${orderId}-w${order.procedures.length + 1}`,
      authorization: startingAuthorization(charge),
      ...work,
      charge,
    });
    return Promise.resolve({ ...order });
  }

  editWork({
    orderId,
    procedureId,
    after,
    charge,
    authorization,
    notice,
  }: WorkEditInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    const work = order.procedures.find((p) => p.id === procedureId)!;
    Object.assign(
      work,
      after,
      { charge: charge.to, authorization },
      notice && { edit: notice },
    );
    return Promise.resolve({ ...order });
  }

  removeWork(orderId: string, { id }: { id: string }) {
    const order = this.rows.find((o) => o.id === orderId)!;
    order.procedures = order.procedures.filter((p) => p.id !== id);
    return Promise.resolve({ ...order });
  }

  changeUnits({ orderId, procedureId, to }: UnitsChangeInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    const work = order.procedures.find((p) => p.id === procedureId)!;
    work.charge = { ...work.charge!, units: to };
    return Promise.resolve({ ...order });
  }

  setMissingPrice({ orderId, procedureId, unitPrice }: MissingPriceInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    const work = order.procedures.find((p) => p.id === procedureId)!;
    work.charge = { ...(work.charge ?? NO_CHARGE), unitPrice };
    return Promise.resolve({ ...order });
  }

  changeQuote({ orderId, procedureId, to }: QuoteChangeInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    const work = order.procedures.find((p) => p.id === procedureId)!;
    Object.assign(work, to);
    return Promise.resolve({ ...order });
  }

  changeDiscount({ orderId, to }: DiscountChangeInput) {
    const order = this.rows.find((o) => o.id === orderId)!;
    order.discount = to;
    return Promise.resolve({ ...order });
  }

  changeStatus(input: StatusChangeInput) {
    const order = this.rows.find((o) => o.id === input.orderId)!;
    const same =
      order.missingInfo === input.from.missingInfo &&
      (order.cancellation === null) === (input.from.cancellation === null);
    if (!same) {
      return Promise.reject(
        new Conflict(
          'El estado de la orden cambió; intenta de nuevo.',
          'ORDER_STATUS_CHANGED',
        ),
      );
    }
    order.missingInfo = input.to.missingInfo;
    order.cancellation = input.to.cancellation;
    this.statusChanges.push(input);
    return Promise.resolve({
      ...order,
      procedures: order.procedures.map((p) => ({ ...p })),
    });
  }

  findByNumber(number: string) {
    return Promise.resolve(this.rows.find((o) => o.number === number) ?? null);
  }

  setPaymentStatus(id: string, status: PaymentStatus | null) {
    this.rows.find((o) => o.id === id)!.paymentStatus = status;
    return Promise.resolve();
  }
}
