import {
  BusinessRuleViolation,
  Forbidden,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  compareCards,
  findMoveProblem,
  isVisibleOnBoard,
  normalizeMoveReason,
  PRODUCTION_STATES,
  type Authorization,
  type Priority,
  type ProductionState,
  type Role,
} from '../domain/production.js';
import { OrderDirectory, ProductionRepository } from './ports.js';

export interface BoardCard {
  orderId: string;
  orderNumber: string;
  client: string;
  area: 'LAB' | 'CLINIC';
  priority: Priority;
  receivedAt: string;
  procedureId: string;
  workType: string;
  pieces: number;
  authorization: Authorization;
  /** Pendiente de cotización: se ve en el tablero pero no se mueve. */
  blocked: boolean;
}

export type Board = Record<ProductionState, BoardCard[]>;

export interface MoveResult {
  procedureId: string;
  state: ProductionState;
}

/**
 * Tablero de producción: una tarjeta por procedimiento, agrupada por estado y ordenada por prioridad. Un
 * procedimiento sin fila de estado está en Recibida. Pendiente de cotización o rechazado no avanza.
 */
export class ProductionService {
  constructor(
    private readonly production: ProductionRepository,
    private readonly orders: OrderDirectory,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async board(): Promise<Board> {
    const [orders, rows] = await Promise.all([
      this.orders.listAll(),
      this.production.listStates(),
    ]);
    const stored = new Map(rows.map((r) => [r.procedureId, r]));
    const now = this.now();

    const cards = orders.flatMap((order) =>
      order.procedures.flatMap((procedure) => {
        const row = stored.get(procedure.id);
        const state = row?.state ?? 'RECEIVED';
        const visible = isVisibleOnBoard(
          {
            authorization: procedure.authorization,
            state,
            updatedAt: row?.updatedAt ?? null,
          },
          now,
        );
        if (!visible) return [];
        return [
          {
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
              procedureId: procedure.id,
              workType: procedure.workType,
              pieces: procedure.pieces,
              authorization: procedure.authorization,
              blocked: procedure.authorization !== 'AUTHORIZED',
            } satisfies BoardCard,
          },
        ];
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
    actor: { userId: string; role: Role },
    rawReason?: string,
  ): Promise<MoveResult> {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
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
}
