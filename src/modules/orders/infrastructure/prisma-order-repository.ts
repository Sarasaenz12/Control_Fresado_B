import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import {
  writeAudit,
  type AuditAction,
  type AuditData,
} from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type {
  Charge,
  OrderRecord,
  OrderSort,
  PaymentStatus,
} from '../domain/order.js';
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
} from '../application/order-repository.js';
import { nextOrderNumber } from '../domain/order-number.js';
import { NO_CHARGE } from '../domain/order-price.js';
import type { WorkAnswers } from '../domain/work-answers.js';
import { describeWork, type Work } from '../domain/work-edit.js';
import { startingAuthorization } from '../domain/quote.js';
import type { OrderStatus } from '../domain/order-status.js';
import { requestColumns } from './prisma-order-request-repository.js';

/** Turno para numerar pedidos del catálogo. */
const PLACING_LOCK = 7301;

const withProcedures = {
  procedures: {
    where: { removedAt: null },
    select: {
      id: true,
      workType: true,
      pieces: true,
      teeth: true,
      color: true,
      answers: true,
      authorization: true,
      unitPrice: true,
      toQuote: true,
      units: true,
      quoted: true,
      editedAt: true,
      editSummary: true,
    },
    orderBy: { id: 'asc' },
  },
  payments: { where: { voidedAt: null }, select: { amount: true } },
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof withProcedures }>;

const toRecord = (row: OrderRow): OrderRecord => ({
  id: row.id,
  number: row.number,
  client: row.client,
  clientId: row.clientId,
  technicianId: row.technicianId,
  area: row.area,
  priority: row.priority,
  paymentStatus: row.paymentStatus,
  paid: row.payments.reduce((sum, p) => sum + p.amount, 0),
  receivedAt: row.receivedAt,
  fromCatalog: row.placedById !== null,
  missingInfo: row.missingInfo,
  // Las tres columnas de la cancelación se escriben juntas: basta mirar la fecha.
  cancellation:
    row.cancelledAt && row.cancelReason && row.cancelledById
      ? {
          at: row.cancelledAt,
          reason: row.cancelReason,
          byId: row.cancelledById,
        }
      : null,
  discount:
    row.discount !== null && row.discountReason !== null
      ? { amount: row.discount, reason: row.discountReason }
      : null,
  procedures: row.procedures.map(
    ({ editedAt, editSummary, unitPrice, toQuote, units, quoted, ...p }) => ({
      ...p,
      // Solo se escribe lo que ya pasó por `cleanAnswers`.
      answers: p.answers as WorkAnswers | null,
      edit:
        editedAt && editSummary ? { at: editedAt, summary: editSummary } : null,
      charge: { unitPrice, toQuote, units, quoted },
    }),
  ),
});

/** Trabajo que espera valor o respuesta: lo mismo que calcula `hasPendingQuote`. */
const WAITING_QUOTE = {
  removedAt: null,
  authorization: { not: 'REJECTED' },
  OR: [{ toQuote: true }, { authorization: 'PENDING_QUOTE' }],
} satisfies Prisma.OrderProcedureWhereInput;

/** El estado de la orden en sus columnas. */
const statusColumns = (status: OrderStatus) => ({
  missingInfo: status.missingInfo,
  cancelledAt: status.cancellation?.at ?? null,
  cancelReason: status.cancellation?.reason ?? null,
  cancelledById: status.cancellation?.byId ?? null,
});

/**
 * Orden de la lista. `urgency`: Prime primero (el enum declara NORMAL antes que PRIME, así que va descendente) y luego
 * las más antiguas, que son las de fecha comprometida más cercana.
 */
const orderByFor = (
  sort: OrderSort = 'recent',
): Prisma.OrderOrderByWithRelationInput[] =>
  sort === 'urgency'
    ? [{ priority: 'desc' }, { receivedAt: 'asc' }, { number: 'asc' }]
    : [{ receivedAt: 'desc' }, { number: 'asc' }];

/** Las respuestas en su columna: un JSON vacío se escribe y se busca como nulo de la base. */
const answersColumn = (answers: WorkAnswers | null | undefined) =>
  answers ? { ...answers } : Prisma.DbNull;

/** Un trabajo tal como se lee, para no pisar el cambio de otra persona. */
const sameWork = ({ answers, ...work }: Work) => ({
  ...work,
  answers: { equals: answersColumn(answers) },
});

/** Un trabajo en la bitácora, con el precio que quedó si lo tiene. */
const logWork = (work: Work, charge: Charge = NO_CHARGE): AuditData => ({
  work: describeWork(work),
  ...(charge.unitPrice !== null && { unitPrice: charge.unitPrice }),
});

const workChanged = () =>
  new Conflict(
    'Ese trabajo cambió mientras lo editabas; intenta de nuevo.',
    'WORK_CHANGED',
  );

@Injectable()
export class PrismaOrderRepository extends OrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filter: OrderFilter) {
    const where: Prisma.OrderWhereInput = {
      area: filter.area,
      priority: filter.priority,
      // Sin distinguir mayúsculas: «d00» encuentra la `D001`.
      number: filter.number
        ? { contains: filter.number, mode: 'insensitive' }
        : undefined,
      client: filter.client
        ? { contains: filter.client, mode: 'insensitive' }
        : undefined,
      id: filter.ids ? { in: filter.ids } : undefined,
      clientId: filter.clientId,
      receivedAt: { gte: filter.receivedFrom, lt: filter.receivedBefore },
      cancelledAt: filter.quote ? null : undefined,
      AND: [
        ...(filter.authorization
          ? [
              {
                procedures: {
                  some: {
                    authorization: filter.authorization,
                    removedAt: null,
                  },
                },
              },
            ]
          : []),
        ...(filter.quote ? [{ procedures: { some: WAITING_QUOTE } }] : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: withProcedures,
        orderBy: orderByFor(filter.sort),
        take: filter.limit,
        skip: filter.offset,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  async listAll() {
    const rows = await this.prisma.order.findMany({
      include: withProcedures,
      orderBy: [{ receivedAt: 'asc' }, { number: 'asc' }],
    });
    return rows.map(toRecord);
  }

  async findById(id: string) {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: withProcedures,
    });
    return row ? toRecord(row) : null;
  }

  async create(order: NewOrder) {
    try {
      // Orden y procedimientos en una sola escritura anidada: o se crean todos o ninguno.
      // Con su rastro en la bitácora en la misma transacción (las que trae la sincronización quedan a nombre del sistema).
      return toRecord(
        await this.prisma.$transaction((tx) => this.insert(tx, order)),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ese número de orden ya existe.',
          'ORDER_NUMBER_TAKEN',
        );
      }
      throw error;
    }
  }

  place({ letter, request, requestKey, placedById, ...order }: NewPlacedOrder) {
    return this.prisma.$transaction(async (tx) => {
      // Un pedido a la vez: así dos clientes no reciben el mismo número ni un doble envío crea dos órdenes.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PLACING_LOCK})`;
      const sent = await tx.order.findUnique({
        where: { requestKey },
        include: withProcedures,
      });
      if (sent) return { order: toRecord(sent), isNew: false };
      const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
        SELECT COALESCE(MAX(SUBSTRING("number" FROM 2)::int), 0) AS "last"
        FROM "Order" WHERE "number" ~ ${`^${letter}[0-9]+$`}`;
      const row = await this.insert(
        tx,
        { ...order, number: nextOrderNumber(letter, last) },
        {
          requestKey,
          placedBy: { connect: { id: placedById } },
          request: {
            create: {
              ...requestColumns(request),
              consentAt: request.patient && order.receivedAt,
            },
          },
        },
      );
      return { order: toRecord(row), isNew: true };
    });
  }

  /** Orden, trabajos y rastro en la misma transacción: o queda todo o nada. */
  private async insert(
    tx: Prisma.TransactionClient,
    order: NewOrder,
    /** Lo propio de un pedido del catálogo. */
    placed?: Pick<
      Prisma.OrderCreateInput,
      'requestKey' | 'placedBy' | 'request'
    >,
  ) {
    const created = await tx.order.create({
      data: {
        number: order.number,
        client: order.client,
        ...(order.clientId && {
          clientRecord: { connect: { id: order.clientId } },
        }),
        ...(order.technicianId && {
          technician: { connect: { id: order.technicianId } },
        }),
        area: order.area,
        priority: order.priority,
        paymentStatus: order.paymentStatus ?? null,
        receivedAt: order.receivedAt,
        procedures: {
          create: order.procedures.map(({ charge, ...work }) => ({
            ...work,
            answers: answersColumn(work.answers),
            ...(charge ?? NO_CHARGE),
            authorization: startingAuthorization(charge),
          })),
        },
        ...placed,
      },
      include: withProcedures,
    });
    await writeAudit(tx, {
      action: 'ORDER_CREATED',
      entity: 'Order',
      entityId: created.id,
      after: {
        number: created.number,
        area: created.area,
        priority: created.priority,
        procedures: created.procedures.length,
        ...(placed && { origin: 'CATALOG' }),
      },
    });
    return created;
  }

  async changeAuthorization({
    orderId,
    procedureId,
    from,
    to,
    changedById,
    at,
  }: AuthorizationChangeInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por estado anterior es el candado: si otra petición lo cambió antes, no cuenta ninguna fila.
      const { count } = await tx.orderProcedure.updateMany({
        where: {
          id: procedureId,
          orderId,
          authorization: from,
          removedAt: null,
        },
        data: { authorization: to },
      });
      if (count === 0) {
        throw new Conflict(
          'La autorización cambió; intenta de nuevo.',
          'AUTHORIZATION_CHANGED',
        );
      }
      await tx.authorizationChange.create({
        data: {
          procedureId,
          fromStatus: from,
          toStatus: to,
          changedById,
          changedAt: at,
        },
      });
      await writeAudit(tx, {
        action: 'ORDER_PROCEDURE_AUTHORIZATION_CHANGED',
        entity: 'OrderProcedure',
        entityId: procedureId,
        before: { authorization: from },
        after: { authorization: to, orderId },
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  async changeArea({ orderId, from, to, changedById, at }: AreaChangeInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por área anterior es el candado: si otra petición la cambió antes, no cuenta ninguna fila.
      const { count } = await tx.order.updateMany({
        where: { id: orderId, area: from },
        data: { area: to },
      });
      if (count === 0) {
        throw new Conflict('El área cambió; intenta de nuevo.', 'AREA_CHANGED');
      }
      await tx.areaChange.create({
        data: {
          orderId,
          fromArea: from,
          toArea: to,
          changedById,
          changedAt: at,
        },
      });
      await writeAudit(tx, {
        action: 'ORDER_AREA_CHANGED',
        entity: 'Order',
        entityId: orderId,
        before: { area: from },
        after: { area: to },
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  async changeClient({ orderId, from, to }: ClientChangeInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por la ficha anterior es el candado: si otra petición la cambió antes, no cuenta ninguna fila.
      const { count } = await tx.order.updateMany({
        where: { id: orderId, clientId: from.clientId },
        data: to,
      });
      if (count === 0) {
        throw new Conflict(
          'El cliente de la orden cambió; intenta de nuevo.',
          'ORDER_CLIENT_CHANGED',
        );
      }
      await writeAudit(tx, {
        action: 'ORDER_CLIENT_CHANGED',
        entity: 'Order',
        entityId: orderId,
        before: { ...from },
        after: { ...to },
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  async changeTechnician({ orderId, from, to, names }: TechnicianChangeInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por el técnico anterior es el candado: si otra petición lo cambió antes, no cuenta ninguna fila.
      const { count } = await tx.order.updateMany({
        where: { id: orderId, technicianId: from },
        data: { technicianId: to },
      });
      if (count === 0) {
        throw new Conflict(
          'El técnico de la orden cambió; intenta de nuevo.',
          'ORDER_TECHNICIAN_CHANGED',
        );
      }
      await writeAudit(tx, {
        action: 'ORDER_TECHNICIAN_ASSIGNED',
        entity: 'Order',
        entityId: orderId,
        before: { technician: names.from },
        after: { technician: names.to },
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  addWork(orderId: string, work: Work, charge: Charge) {
    return this.logged(orderId, async (tx) => {
      await tx.orderProcedure.create({
        data: {
          orderId,
          ...work,
          answers: answersColumn(work.answers),
          ...charge,
          authorization: startingAuthorization(charge),
        },
      });
      return { action: 'ORDER_WORK_ADDED', after: logWork(work, charge) };
    });
  }

  editWork({
    orderId,
    procedureId,
    before,
    after,
    charge,
    authorization,
    notice,
  }: WorkEditInput) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.orderProcedure.updateMany({
        // Los datos leídos son el candado: si otra persona lo cambió antes, no se pisa su cambio.
        where: {
          id: procedureId,
          orderId,
          removedAt: null,
          ...sameWork(before),
        },
        data: {
          ...after,
          answers: answersColumn(after.answers),
          ...charge.to,
          authorization,
          ...(notice && { editedAt: notice.at, editSummary: notice.summary }),
        },
      });
      if (count === 0) throw workChanged();
      return {
        action: 'ORDER_WORK_EDITED',
        before: logWork(before, charge.from),
        after: logWork(after, charge.to),
      };
    });
  }

  removeWork(
    orderId: string,
    { id, ...work }: Work & { id: string },
    at: Date,
  ) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.orderProcedure.updateMany({
        where: { id, orderId, removedAt: null, ...sameWork(work) },
        data: { removedAt: at },
      });
      if (count === 0) throw workChanged();
      return { action: 'ORDER_WORK_REMOVED', before: logWork(work) };
    });
  }

  changeUnits({ orderId, procedureId, from, to, log }: UnitsChangeInput) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.orderProcedure.updateMany({
        where: { id: procedureId, orderId, removedAt: null, units: from },
        data: { units: to },
      });
      if (count === 0) throw workChanged();
      return {
        action: 'ORDER_UNITS_CHANGED',
        before: { work: log.work, units: log.before },
        after: { work: log.work, units: log.after },
      };
    });
  }

  setMissingPrice({
    orderId,
    procedureId,
    unitPrice,
    work,
  }: MissingPriceInput) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.orderProcedure.updateMany({
        where: {
          id: procedureId,
          orderId,
          removedAt: null,
          unitPrice: null,
          toQuote: false,
        },
        data: { unitPrice },
      });
      if (count === 0) throw workChanged();
      return {
        action: 'ORDER_PRICE_SET',
        before: { work, price: null },
        after: { work, price: unitPrice },
      };
    });
  }

  changeQuote({
    orderId,
    procedureId,
    work,
    from,
    to,
    answer,
    reason,
    changedById,
    at,
  }: QuoteChangeInput) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.orderProcedure.updateMany({
        where: {
          id: procedureId,
          orderId,
          removedAt: null,
          authorization: from.authorization,
          ...from.charge,
        },
        data: { authorization: to.authorization, ...to.charge },
      });
      if (count === 0) throw workChanged();
      if (from.authorization !== to.authorization) {
        await tx.authorizationChange.create({
          data: {
            procedureId,
            fromStatus: from.authorization,
            toStatus: to.authorization,
            changedById,
            changedAt: at,
          },
        });
      }
      return answer
        ? {
            action: 'ORDER_QUOTE_ANSWERED',
            after: {
              work,
              quote: to.charge.unitPrice,
              answer,
              ...(changedById === null && { origin: 'CATALOG' }),
            },
            reason: reason ?? undefined,
          }
        : {
            action: 'ORDER_QUOTE_VALUED',
            before: {
              work,
              quote: from.charge.quoted ? from.charge.unitPrice : null,
            },
            after: { work, quote: to.charge.unitPrice },
            reason: reason ?? undefined,
          };
    });
  }

  changeDiscount({ orderId, from, to }: DiscountChangeInput) {
    return this.logged(orderId, async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, discount: from?.amount ?? null },
        data: {
          discount: to?.amount ?? null,
          discountReason: to?.reason ?? null,
        },
      });
      if (count === 0) {
        throw new Conflict(
          'El descuento cambió; intenta de nuevo.',
          'DISCOUNT_CHANGED',
        );
      }
      return {
        action: 'ORDER_DISCOUNT_CHANGED',
        before: { discount: from?.amount ?? null },
        after: { discount: to?.amount ?? null },
        reason: to?.reason,
      };
    });
  }

  /** Hace el cambio de un trabajo o del cobro y deja su rastro en la misma transacción. */
  private logged(
    orderId: string,
    change: (tx: Prisma.TransactionClient) => Promise<{
      action: AuditAction;
      before?: AuditData;
      after?: AuditData;
      reason?: string;
    }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const entry = await change(tx);
      await writeAudit(tx, {
        ...entry,
        entity: 'Order',
        entityId: orderId,
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  async changeStatus(input: StatusChangeInput) {
    const { orderId, from, to } = input;
    return this.prisma.$transaction(async (tx) => {
      // El filtro por el estado leído es el candado: si otra petición lo cambió antes, no cuenta ninguna fila.
      const { count } = await tx.order.updateMany({
        where: {
          id: orderId,
          missingInfo: from.missingInfo,
          cancelledAt: from.cancellation ? { not: null } : null,
        },
        data: statusColumns(to),
      });
      if (count === 0) {
        throw new Conflict(
          'El estado de la orden cambió; intenta de nuevo.',
          'ORDER_STATUS_CHANGED',
        );
      }
      await writeAudit(tx, {
        action: `ORDER_${input.event}`,
        entity: 'Order',
        entityId: orderId,
        before: {
          missingInfo: from.missingInfo,
          cancelled: !!from.cancellation,
        },
        after: { missingInfo: to.missingInfo, cancelled: !!to.cancellation },
        reason: input.note,
      });
      return toRecord(
        await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: withProcedures,
        }),
      );
    });
  }

  async findByNumber(number: string) {
    const row = await this.prisma.order.findUnique({
      where: { number },
      include: withProcedures,
    });
    return row ? toRecord(row) : null;
  }

  async setPaymentStatus(id: string, status: PaymentStatus | null) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.order.findUniqueOrThrow({
        where: { id },
        select: { paymentStatus: true },
      });
      await tx.order.update({ where: { id }, data: { paymentStatus: status } });
      await writeAudit(tx, {
        action: 'ORDER_PAYMENT_SYNCED',
        entity: 'Order',
        entityId: id,
        before: { paymentStatus: current.paymentStatus },
        after: { paymentStatus: status },
      });
    });
  }
}
