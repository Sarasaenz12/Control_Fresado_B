import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { dayRange } from '../../../common/time/day-range.js';
import type { ClientsLookup, ClientType } from '../../clients/index.js';
import type { PriceList } from '../../products/index.js';
import type { TechniciansLookup } from '../../users/index.js';
import { dueDay } from '../domain/due-date.js';
import {
  autoUnits,
  findDiscountProblem,
  NO_CHARGE,
  priceOrder,
  workPrice,
  type OrderPricing,
  type WorkPrice,
} from '../domain/order-price.js';
import {
  clientTypeOf,
  hasClientLetter,
  normalizeOrderNumber,
} from '../domain/order-number.js';
import {
  countablePieces,
  hasPendingQuote,
  type Authorization,
  type Charge,
  type Discount,
  type OrderArea,
  type OrderPriority,
  type OrderRecord,
  type ProcedureRecord,
} from '../domain/order.js';
import {
  describeWork,
  editSummary,
  type Work,
  type WorkInput,
} from '../domain/work-edit.js';
import {
  applyStatusAction,
  findStatusProblem,
  needsNote,
  normalizeStatusNote,
  STATUS_EVENTS,
  type StatusAction,
} from '../domain/order-status.js';
import { OrderRepository, type OrderFilter } from './order-repository.js';
import { defaultTechnician } from './default-technician.js';
import type { OrderAssignment } from './order-assignment.js';
import type { OrderEditing } from './order-editing.js';
import type { OrderCancellation } from './order-cancellation.js';

/** Un trabajo con su precio: sin los datos internos de cómo se guarda. */
export type ProcedureView = Omit<ProcedureRecord, 'edit' | 'charge'> & {
  price: WorkPrice;
};

/** Lo único que sale por la API de una orden. */
export interface OrderView {
  id: string;
  number: string;
  client: string;
  /** Ficha del cliente; null = solo se conoce el nombre. */
  clientId: string | null;
  /** Técnico del laboratorio; null = sin asignar. Puede ser uno ya desactivado. */
  technicianId: string | null;
  area: OrderRecord['area'];
  priority: OrderRecord['priority'];
  /** Informativo; null = no informado. */
  paymentStatus: OrderRecord['paymentStatus'];
  /** Instante de recepción (ISO 8601, UTC). */
  receivedAt: string;
  /** Fecha comprometida (`AAAA-MM-DD`): Normal 3 días hábiles, Prime 1, desde el día de recepción. */
  dueDate: string;
  procedures: ProcedureView[];
  /** Lo que se cobra: trabajos, recargo Prime, descuento y total, en pesos. */
  pricing: OrderPricing;
  /** Piezas que cuentan (sin los procedimientos rechazados). */
  countablePieces: number;
  /** Algún procedimiento espera cotización; los demás pueden avanzar. */
  pendingQuote: boolean;
  /** Qué le falta a la orden; null = nada. Solo avisa, no bloquea. */
  missingInfo: string | null;
  /** Cancelación (instante ISO 8601 y motivo); null = no está cancelada. */
  cancellation: { at: string; reason: string } | null;
}

/** Lo que Camila escribe al crear una orden a mano. El área es obligatoria y no tiene valor por defecto. */
export interface CreateOrderInput {
  number: string;
  /** Ficha elegida en la lista de clientes. Va esta o `client`, no las dos (lo valida el DTO). */
  clientId?: string;
  /** Nombre escrito, sin ficha. */
  client?: string;
  area: OrderArea;
  priority?: OrderPriority;
  procedures: WorkInput[];
}

const clean = (text: string) => text.trim().replace(/\s+/g, ' ');

const toWork = (w: WorkInput): Work => ({
  workType: clean(w.workType),
  pieces: w.pieces,
  teeth: w.teeth ? clean(w.teeth) : null,
  color: w.color ? clean(w.color) : null,
});

/** Solo lo que se escribe de un trabajo ya guardado. */
const writtenWork = ({ workType, pieces, teeth, color }: Work): Work => ({
  workType,
  pieces,
  teeth,
  color,
});

/** Tope de trabajos de una orden, el mismo al crearla y al agregar. */
export const MAX_WORKS = 50;

export type OrderListQuery = Omit<
  OrderFilter,
  'receivedFrom' | 'receivedBefore'
> & { from?: string; to?: string };

export interface OrderListView {
  items: OrderView[];
  total: number;
}

const toView = (o: OrderRecord, timeZone: string): OrderView => ({
  id: o.id,
  number: o.number,
  client: o.client,
  clientId: o.clientId,
  technicianId: o.technicianId,
  area: o.area,
  priority: o.priority,
  paymentStatus: o.paymentStatus,
  receivedAt: o.receivedAt.toISOString(),
  dueDate: dueDay(o.priority, o.receivedAt, timeZone),
  procedures: o.procedures.map((p) => {
    const { edit: _edit, charge: _charge, ...work } = p;
    return { ...work, price: workPrice(p) };
  }),
  pricing: priceOrder(o.priority, o.procedures, o.discount ?? null),
  countablePieces: countablePieces(o.procedures),
  pendingQuote: hasPendingQuote(o.procedures),
  missingInfo: o.missingInfo,
  cancellation: o.cancellation && {
    at: o.cancellation.at.toISOString(),
    reason: o.cancellation.reason,
  },
});

export class OrdersService
  implements OrderCancellation, OrderAssignment, OrderEditing
{
  constructor(
    private readonly orders: OrderRepository,
    private readonly clients: ClientsLookup,
    private readonly technicians: TechniciansLookup,
    private readonly prices: PriceList,
    /** Reloj inyectable: las pruebas fijan la hora. */
    private readonly now: () => Date = () => new Date(),
    /** Zona horaria del laboratorio: de ella depende el día de recepción y, con él, la fecha comprometida. */
    private readonly timeZone: string = 'America/Bogota',
  ) {}

  private view(order: OrderRecord): OrderView {
    return toView(order, this.timeZone);
  }

  /**
   * Camila crea una orden a mano (p. ej. las de clínica). Número sin letra de 5 dígitos, único; todos los procedimientos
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
    // Mientras siga vivo el Google Form, las letras D/T las asigna solo su Apps Script: si Camila usara una, el
    // contador del script podría repetirla y la sincronización del Sheet pisaría su orden.
    if (hasClientLetter(number)) {
      throw new BusinessRuleViolation(
        'Las órdenes con letra (D, T) las numera el formulario de pedidos. Usa un número sin letra.',
        'ORDER_NUMBER_RESERVED',
      );
    }
    const { type, ...client } = await this.clientOf(input);
    const works = input.procedures.map(toWork);
    const created = await this.orders.create({
      number,
      ...client,
      technicianId: await defaultTechnician(this.technicians),
      area: input.area,
      priority: input.priority ?? 'NORMAL',
      receivedAt: this.now(),
      procedures: await Promise.all(
        works.map(async (work) => ({
          ...work,
          charge: await this.chargeOf(work.workType, type),
        })),
      ),
    });
    return this.view(created);
  }

  /**
   * Camila une la orden con la ficha de su cliente (las que llegan del Sheet solo traen el nombre), o la corrige. El
   * nombre escrito en la orden se conserva; si venía de otra ficha, pasa a ser el de la nueva.
   */
  async setClient(orderId: string, clientId: string): Promise<OrderView> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (order.clientId === clientId) {
      throw new BusinessRuleViolation(
        'La orden ya es de ese cliente.',
        'CLIENT_UNCHANGED',
      );
    }
    const chosen = await this.clientOf({ clientId });
    return this.view(
      await this.orders.changeClient({
        orderId,
        from: { clientId: order.clientId, client: order.client },
        to: { clientId, client: order.clientId ? chosen.client : order.client },
      }),
    );
  }

  /** Recepción o Camila pasan la orden completa a un técnico activo. Sus trabajos siguen en el estado en que iban. */
  async assignTechnician(orderId: string, technicianId: string) {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (order.cancellation) {
      throw new BusinessRuleViolation(
        'La orden está cancelada: reábrela para asignarla.',
        'ORDER_CANCELLED',
      );
    }
    const technician = (await this.technicians.activeTechnicians()).find(
      (t) => t.id === technicianId,
    );
    if (!technician) {
      throw new BusinessRuleViolation(
        'Elige un técnico activo del laboratorio.',
        'TECHNICIAN_NOT_ACTIVE',
      );
    }
    if (order.technicianId === technicianId) {
      throw new BusinessRuleViolation(
        'La orden ya es de ese técnico.',
        'TECHNICIAN_UNCHANGED',
      );
    }
    const from = order.technicianId;
    await this.orders.changeTechnician({
      orderId,
      from,
      to: technicianId,
      names: {
        from: from && (await this.technicians.nameOf(from)),
        to: technician.name,
      },
    });
  }

  async addWork(orderId: string, input: WorkInput) {
    const order = await this.editable(orderId);
    if (order.procedures.length >= MAX_WORKS) {
      throw new BusinessRuleViolation(
        `Una orden tiene máximo ${MAX_WORKS} trabajos.`,
        'TOO_MANY_WORKS',
      );
    }
    const work = toWork(input);
    const charge = await this.chargeOf(
      work.workType,
      await this.priceListOf(order),
    );
    return this.view(await this.orders.addWork(orderId, work, charge));
  }

  async editWork(
    orderId: string,
    procedureId: string,
    input: WorkInput,
    inProductionSince: Date | null,
  ) {
    const order = await this.editable(orderId);
    const current = this.workOf(order, procedureId);
    const { edit } = current;
    const before = writtenWork(current);
    const after = toWork(input);
    const summary = editSummary(before, after);
    if (!summary) {
      throw new BusinessRuleViolation('No cambiaste nada.', 'WORK_UNCHANGED');
    }
    // Varios cambios seguidos mientras se produce se avisan todos, no solo el último.
    const previous =
      edit && inProductionSince && edit.at > inProductionSince
        ? `${edit.summary}; `
        : '';
    return this.view(
      await this.orders.editWork({
        orderId,
        procedureId,
        before,
        after,
        charge: {
          from: current.charge ?? NO_CHARGE,
          to: await this.chargeAfterEdit(order, current, after),
        },
        notice: inProductionSince
          ? { at: this.now(), summary: previous + summary }
          : undefined,
      }),
    );
  }

  async removeWork(orderId: string, procedureId: string) {
    const work = this.workOf(await this.editable(orderId), procedureId);
    return this.view(
      await this.orders.removeWork(
        orderId,
        { id: work.id, ...writtenWork(work) },
        this.now(),
      ),
    );
  }

  /** Recepción o Camila corrigen la cantidad a cobrar, no el precio. `null` = volver a la que calcula Vantia. */
  async setUnits(orderId: string, procedureId: string, units: number | null) {
    const work = this.workOf(await this.editable(orderId), procedureId);
    const auto = autoUnits(work);
    const before = workPrice(work).units;
    const after = units ?? auto;
    if (before === after) {
      throw new BusinessRuleViolation(
        'Ya se cobra esa cantidad.',
        'UNITS_UNCHANGED',
      );
    }
    return this.view(
      await this.orders.changeUnits({
        orderId,
        procedureId,
        from: work.charge?.units ?? null,
        // La misma que calcula Vantia no es una corrección: así sigue a los dientes si cambian.
        to: after === auto ? null : after,
        log: { work: describeWork(work), before, after },
      }),
    );
  }

  /** Camila hace un descuento puntual sobre el total, con motivo. Los precios no se tocan. */
  async setDiscount(orderId: string, amount: number, rawReason: string) {
    const order = await this.editable(orderId);
    const reason = normalizeStatusNote(rawReason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'Escribe el motivo, de 3 a 200 caracteres.',
        'DISCOUNT_REASON_INVALID',
      );
    }
    const problem = findDiscountProblem(this.view(order).pricing, amount);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    return this.changeDiscount(order, { amount, reason });
  }

  async removeDiscount(orderId: string) {
    const order = await this.editable(orderId);
    if (!order.discount) {
      throw new BusinessRuleViolation(
        'La orden no tiene descuento.',
        'NO_DISCOUNT',
      );
    }
    return this.changeDiscount(order, null);
  }

  private async changeDiscount(order: OrderRecord, to: Discount | null) {
    return this.view(
      await this.orders.changeDiscount({
        orderId: order.id,
        from: order.discount ?? null,
        to,
      }),
    );
  }

  /** Lo que se cobra por un producto pedido hoy. Sin saber de qué lista es el cliente, no se pone precio. */
  private async chargeOf(
    workType: string,
    list: ClientType | null,
  ): Promise<Charge> {
    if (list === null) return NO_CHARGE;
    const unitPrice = await this.prices.priceOf(list, workType);
    return { unitPrice, toQuote: unitPrice === null, units: null };
  }

  /** El precio solo cambia con el producto; la cantidad corregida deja de valer si cambian los dientes o las piezas. */
  private async chargeAfterEdit(
    order: OrderRecord,
    { charge, ...before }: ProcedureRecord,
    after: Work,
  ): Promise<Charge> {
    if (before.workType !== after.workType) {
      return this.chargeOf(after.workType, await this.priceListOf(order));
    }
    const sameUnits =
      before.pieces === after.pieces && before.teeth === after.teeth;
    return {
      ...(charge ?? NO_CHARGE),
      ...(!sameUnits && { units: null }),
    };
  }

  /** La lista de precios la da la ficha del cliente; sin ella, la letra del número (`D` o `T`). */
  private async priceListOf(order: OrderRecord): Promise<ClientType | null> {
    const client =
      order.clientId && (await this.clients.findById(order.clientId));
    return client ? client.type : clientTypeOf(order.number);
  }

  private async editable(orderId: string): Promise<OrderRecord> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (order.cancellation) {
      throw new BusinessRuleViolation(
        'La orden está cancelada: reábrela para cambiarla.',
        'ORDER_CANCELLED',
      );
    }
    return order;
  }

  private workOf(order: OrderRecord, procedureId: string): ProcedureRecord {
    const work = order.procedures.find((p) => p.id === procedureId);
    if (!work) {
      throw new NotFound(
        'El procedimiento no existe en esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    return work;
  }

  /** El nombre se copia de la ficha: la orden muestra a quién se le hizo, aunque la ficha se corrija después. */
  private async clientOf({
    clientId,
    client,
  }: Pick<CreateOrderInput, 'clientId' | 'client'>) {
    if (!clientId) {
      return { client: clean(client ?? ''), clientId: null, type: null };
    }
    const chosen = await this.clients.findById(clientId);
    if (!chosen) {
      throw new NotFound('El cliente no existe.', 'CLIENT_NOT_FOUND');
    }
    if (!chosen.active) {
      throw new BusinessRuleViolation(
        'Ese cliente está apagado. Préndelo en la lista de clientes para usarlo.',
        'CLIENT_INACTIVE',
      );
    }
    return { client: chosen.name, clientId, type: chosen.type };
  }

  /** `from` y `to`: días del laboratorio (`AAAA-MM-DD`), los dos incluidos. */
  async list({ from, to, ...filter }: OrderListQuery): Promise<OrderListView> {
    const { items, total } = await this.orders.list({
      ...filter,
      receivedFrom: from ? dayRange(from, this.timeZone).from : undefined,
      receivedBefore: to ? dayRange(to, this.timeZone).to : undefined,
    });
    return { items: items.map((o) => this.view(o)), total };
  }

  async get(id: string): Promise<OrderView> {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return this.view(order);
  }

  /**
   * Solo Camila decide si un procedimiento está autorizado, pendiente de cotización o rechazado. Los demás
   * procedimientos de la orden no se tocan y siguen avanzando. Se puede revertir (nada se borra) y cada cambio
   * deja su rastro (de qué a qué, quién, cuándo). El estado de pago no interviene.
   */
  async setAuthorization(
    orderId: string,
    procedureId: string,
    to: Authorization,
    changedById: string,
  ): Promise<OrderView> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    const procedure = order.procedures.find((p) => p.id === procedureId);
    if (!procedure) {
      throw new NotFound(
        'El procedimiento no existe en esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    if (procedure.authorization === to) {
      throw new BusinessRuleViolation(
        'El procedimiento ya tiene ese estado.',
        'AUTHORIZATION_UNCHANGED',
      );
    }
    return this.view(
      await this.orders.changeAuthorization({
        orderId,
        procedureId,
        from: procedure.authorization,
        to,
        changedById,
        at: this.now(),
      }),
    );
  }

  /**
   * Camila cambia el área de cualquier orden (laboratorio ↔ clínica), «por si algo». Cada cambio deja su rastro
   * (anterior, nueva, quién, cuándo) y los reportes cuentan por el área vigente de la orden.
   */
  async changeArea(
    orderId: string,
    to: OrderArea,
    changedById: string,
  ): Promise<OrderView> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (order.area === to) {
      throw new BusinessRuleViolation(
        'La orden ya tiene esa área.',
        'AREA_UNCHANGED',
      );
    }
    return this.view(
      await this.orders.changeArea({
        orderId,
        from: order.area,
        to,
        changedById,
        at: this.now(),
      }),
    );
  }

  /** Camila marca (o actualiza) qué le falta a la orden. Solo avisa: no bloquea ningún movimiento. */
  markMissingInfo(orderId: string, note: string, changedById: string) {
    return this.changeStatus(orderId, 'MARK_MISSING_INFO', note, changedById);
  }

  /** Camila quita la marca cuando llega lo que faltaba. */
  clearMissingInfo(orderId: string, changedById: string) {
    return this.changeStatus(orderId, 'CLEAR_MISSING_INFO', null, changedById);
  }

  /**
   * Cancela la orden completa con motivo; conserva su número. **Quien la invoca verifica antes que no haya nada
   * entregado** (producción, que es dueño de ese estado); aquí solo se valida el estado de la orden.
   */
  cancel(orderId: string, reason: string, changedById: string) {
    return this.changeStatus(orderId, 'CANCEL', reason, changedById);
  }

  /** Reabre una orden cancelada, con motivo. */
  reopen(orderId: string, reason: string, changedById: string) {
    return this.changeStatus(orderId, 'REOPEN', reason, changedById);
  }

  private async changeStatus(
    orderId: string,
    action: StatusAction,
    rawNote: string | null,
    changedById: string,
  ): Promise<OrderView> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    const note = needsNote(action) ? normalizeStatusNote(rawNote ?? '') : null;
    if (needsNote(action) && note === null) {
      throw new BusinessRuleViolation(
        'Escribe de 3 a 200 caracteres.',
        'STATUS_NOTE_INVALID',
      );
    }
    const from = {
      missingInfo: order.missingInfo,
      cancellation: order.cancellation,
    };
    const problem = findStatusProblem(from, action);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    const at = this.now();
    return this.view(
      await this.orders.changeStatus({
        orderId,
        event: STATUS_EVENTS[action],
        note,
        from,
        to: applyStatusAction(from, action, { note, byId: changedById, at }),
        changedById,
        at,
      }),
    );
  }
}
