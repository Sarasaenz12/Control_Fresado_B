import {
  BusinessRuleViolation,
  Forbidden,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  boardProcedures,
  changedWhileProducing,
  compareCards,
  findCancelProblem,
  findMoveProblem,
  normalizeMoveReason,
  PRODUCTION_STATES,
  type Authorization,
  type Priority,
  type ProductionState,
  type Role,
} from '../domain/production.js';
import { dayRange, isValidDay } from '../../../common/time/day-range.js';
import { dueDay } from '../../orders/index.js';
import type { Technician } from '../../users/index.js';
import {
  OrderDirectory,
  ProductionRepository,
  UserDirectory,
  type OrderSnapshot,
} from './ports.js';

export interface BoardCard {
  orderId: string;
  orderNumber: string;
  client: string;
  area: 'LAB' | 'CLINIC';
  priority: Priority;
  receivedAt: string;
  /** Fecha comprometida de la orden (AAAA-MM-DD), calculada igual que en la ficha de la orden. */
  dueDate: string;
  procedureId: string;
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
  /** Lo que el cliente respondió en el catálogo («Sobre implante: 12»); null = nada. */
  details: string | null;
  /** Qué cambió desde que se está haciendo («color: A1 → A2»); null = nada. */
  changed: string | null;
  /** Por cotizar se marca en la tarjeta, pero se mueve igual. */
  authorization: Authorization;
  /** Qué le falta a la orden («Falta información»); null = nada. Solo avisa: la tarjeta se mueve igual. */
  missingInfo: string | null;
  /** Quién hace la orden; null = sin asignar, también si a su técnico lo desactivaron. */
  technician: Technician | null;
}

export type Board = Record<ProductionState, BoardCard[]>;

export interface HistoryEntry {
  id: string;
  changedAt: string;
  orderId: string;
  orderNumber: string | null;
  procedureId: string;
  workType: string | null;
  pieces: number | null;
  from: ProductionState;
  to: ProductionState;
  reason: string | null;
  changedById: string;
  changedByName: string | null;
}

export interface DailyHistory {
  /** Día consultado en la zona horaria del laboratorio (`AAAA-MM-DD`). */
  date: string;
  /** Usuario filtrado, o null si son todos. */
  userId: string | null;
  changes: HistoryEntry[];
  /** Cambios y piezas que llegaron a cada estado ese día (reaperturas incluidas: salen de Entregada). */
  byState: Record<ProductionState, { changes: number; pieces: number }>;
  reopened: number;
}

interface Actor {
  userId: string;
  role: Role;
}

/** Un técnico solo ve y mueve lo suyo (Sara, 23-dic-2026). */
const canWorkOn = (actor: Actor, order: OrderSnapshot) =>
  actor.role !== 'TECHNICIAN' || order.technicianId === actor.userId;

export interface MoveResult {
  procedureId: string;
  state: ProductionState;
}

/**
 * Tablero de producción: una tarjeta por procedimiento, agrupada por estado y ordenada por prioridad. Un
 * procedimiento sin fila de estado está en Recibida. Lo rechazado no avanza; esperar una cotización no frena.
 */
export class ProductionService {
  constructor(
    private readonly production: ProductionRepository,
    private readonly orders: OrderDirectory,
    private readonly users: UserDirectory,
    private readonly timeZone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Un técnico recibe solo sus órdenes; recepción y administración, todas. */
  async board(actor: Actor): Promise<Board> {
    const [orders, rows, technicians] = await Promise.all([
      this.orders.listAll(),
      this.production.listStates(),
      this.users.technicians(),
    ]);
    const technicianById = new Map(technicians.map((t) => [t.id, t]));
    const stored = new Map(rows.map((r) => [r.procedureId, r]));

    // Una orden cancelada sale del tablero completa; sus estados se conservan por si se reabre.
    const cards = orders
      .filter((order) => !order.cancelled && canWorkOn(actor, order))
      .flatMap((order) =>
        boardProcedures(
          order.procedures.map((p) => ({
            ...p,
            state: stored.get(p.id)?.state ?? ('RECEIVED' as const),
          })),
        ).map(({ state, ...procedure }) => {
          return {
            state,
            sort: {
              priority: order.priority,
              receivedAt: order.receivedAt,
              orderNumber: order.number,
              workType: procedure.workType,
            },
            card: {
              orderId: order.id,
              orderNumber: order.number,
              client: order.client,
              area: order.area,
              priority: order.priority,
              receivedAt: order.receivedAt.toISOString(),
              dueDate: dueDay(order.priority, order.receivedAt, this.timeZone),
              procedureId: procedure.id,
              workType: procedure.workType,
              pieces: procedure.pieces,
              teeth: procedure.teeth,
              color: procedure.color,
              details: procedure.details ?? null,
              changed: changedWhileProducing(
                state,
                stored.get(procedure.id)?.updatedAt,
                procedure.edit,
              ),
              authorization: procedure.authorization,
              missingInfo: order.missingInfo,
              technician:
                (order.technicianId &&
                  technicianById.get(order.technicianId)) ||
                null,
            } satisfies BoardCard,
          };
        }),
      );
    cards.sort((a, b) => compareCards(a.sort, b.sort));

    const board = Object.fromEntries(
      PRODUCTION_STATES.map((s) => [s, [] as BoardCard[]]),
    ) as Board;
    for (const { state, card } of cards) board[state].push(card);
    return board;
  }

  async move(
    orderId: string,
    procedureId: string,
    to: ProductionState,
    actor: Actor,
    rawReason?: string,
  ): Promise<MoveResult> {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (!canWorkOn(actor, order)) {
      throw new Forbidden(
        'Esta orden es de otro técnico.',
        'ORDER_OF_ANOTHER_TECHNICIAN',
      );
    }
    const procedure = order.procedures.find((p) => p.id === procedureId);
    if (!procedure) {
      throw new NotFound(
        'Ese procedimiento no es de esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    const from =
      (await this.production.findState(procedureId))?.state ?? 'RECEIVED';
    // Un motivo escrito pero inválido no se ignora en silencio: se avisa (el obligatorio lo exige la regla).
    const reason =
      rawReason === undefined ? null : normalizeMoveReason(rawReason);
    if (rawReason !== undefined && reason === null) {
      throw new BusinessRuleViolation(
        'El motivo debe tener de 3 a 200 caracteres.',
        'MOVE_REASON_INVALID',
      );
    }
    const problem = findMoveProblem({
      authorization: procedure.authorization,
      from,
      to,
      role: actor.role,
      reason,
      orderCancelled: order.cancelled,
    });
    if (problem?.kind === 'FORBIDDEN')
      throw new Forbidden(problem.message, problem.code);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);

    const row = await this.production.move({
      orderId,
      procedureId,
      from,
      to,
      changedById: actor.userId,
      reason,
      at: this.now(),
    });
    return { procedureId, state: row.state };
  }

  /** Técnicos a los que se les puede asignar una orden. */
  technicians(): Promise<Technician[]> {
    return this.users.technicians();
  }

  /**
   * Recepción o Camila asignan la orden completa, o la pasan a otro técnico. Producción es dueño del estado de los
   * trabajos, así que aquí se verifica que quede algo por entregar.
   */
  async assignTechnician(orderId: string, technicianId: string) {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    const progress = await this.production.progress();
    const pending = order.procedures.some(
      (p) =>
        p.authorization !== 'REJECTED' &&
        progress.get(p.id)?.state !== 'DELIVERED',
    );
    if (!pending) {
      throw new BusinessRuleViolation(
        'La orden ya se entregó completa: no se cambia de técnico.',
        'ORDER_ALREADY_DELIVERED',
      );
    }
    await this.orders.assignTechnician(orderId, technicianId);
  }

  /**
   * Camila cancela la orden completa. Producción es dueño del estado de cada procedimiento, así que aquí se verifica
   * que nada esté entregado; el motivo y el estado de la orden los valida el módulo de órdenes, que deja el rastro.
   */
  async cancelOrder(
    orderId: string,
    reason: string,
    actor: { userId: string },
  ): Promise<void> {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    const states = await Promise.all(
      order.procedures.map(
        async (p) =>
          (await this.production.findState(p.id))?.state ?? 'RECEIVED',
      ),
    );
    const problem = findCancelProblem(states);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    await this.orders.cancel(orderId, reason, actor.userId);
  }

  /**
   * Historial de un día (zona horaria del laboratorio), opcionalmente de un usuario: cada cambio de estado con
   * quién, cuándo, de qué a qué y el motivo, y cuánto llegó a cada estado ese día. Solo lo consulta Camila.
   */
  async history(date: string, userId?: string): Promise<DailyHistory> {
    if (!isValidDay(date)) {
      throw new BusinessRuleViolation(
        'La fecha debe ser un día válido (AAAA-MM-DD).',
        'HISTORY_DATE_INVALID',
      );
    }
    const range = dayRange(date, this.timeZone);
    const records = await this.production.listChanges({
      ...range,
      changedById: userId,
    });
    const [orders, names] = await Promise.all([
      this.orders.listAll(),
      this.users.names([...new Set(records.map((r) => r.changedById))]),
    ]);
    const procedures = new Map(
      orders.flatMap((o) =>
        o.procedures.map((p) => [p.id, { number: o.number, ...p }] as const),
      ),
    );

    const changes = records.map((r): HistoryEntry => {
      const procedure = procedures.get(r.procedureId);
      return {
        id: r.id,
        changedAt: r.changedAt.toISOString(),
        orderId: r.orderId,
        orderNumber: procedure?.number ?? null,
        procedureId: r.procedureId,
        workType: procedure?.workType ?? null,
        pieces: procedure?.pieces ?? null,
        from: r.from,
        to: r.to,
        reason: r.reason,
        changedById: r.changedById,
        changedByName: names.get(r.changedById) ?? null,
      };
    });

    const byState = Object.fromEntries(
      PRODUCTION_STATES.map((s) => [s, { changes: 0, pieces: 0 }]),
    ) as DailyHistory['byState'];
    for (const change of changes) {
      byState[change.to].changes += 1;
      byState[change.to].pieces += change.pieces ?? 0;
    }
    return {
      date,
      userId: userId ?? null,
      changes,
      byState,
      reopened: changes.filter((c) => c.from === 'DELIVERED').length,
    };
  }
}
