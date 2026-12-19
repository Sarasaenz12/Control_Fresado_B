import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { normalizeReprocessReason } from '../domain/reprocess.js';
import { normalizeReason } from '../domain/reason.js';
import { reasonRequired } from './reason-required.js';
import { findVerificationProblem } from '../domain/verification.js';
import {
  DiscDirectory,
  OrderDirectory,
  type OrderSnapshot,
} from './directories.js';
import {
  ReprocessRepository,
  type ReprocessRecord,
} from './reprocess-repository.js';
import { VerificationRepository } from './verification-repository.js';

/** Lo único que sale por la API de un reproceso. */
export interface ReprocessView {
  id: string;
  orderId: string;
  procedureId: string;
  originalVerificationId: string;
  discId: string;
  pieces: number;
  reason: string;
  createdById: string;
  createdAt: string;
  /** Si se revirtió (nulo = vigente): el registro se conserva, pero ya no cuenta. */
  revertedAt: string | null;
  revertedById: string | null;
  revertReason: string | null;
}

/** Un reproceso con su orden y su procedimiento: la lista de todos los reprocesos. */
export interface ReprocessListItem extends ReprocessView {
  orderNumber: string;
  client: string;
  area: OrderSnapshot['area'];
  workType: string;
}

const toView = (r: ReprocessRecord): ReprocessView => ({
  id: r.id,
  orderId: r.orderId,
  procedureId: r.procedureId,
  originalVerificationId: r.originalVerificationId,
  discId: r.discId,
  pieces: r.pieces,
  reason: r.reason,
  createdById: r.createdById,
  createdAt: r.createdAt.toISOString(),
  revertedAt: r.revertedAt?.toISOString() ?? null,
  revertedById: r.revertedById,
  revertReason: r.revertReason,
});

/**
 * Reproceso: se rehízo una pieza ya verificada. Exige motivo y enlaza el fresado original, que **no se toca**.
 * Suma a la trazabilidad y a las piezas físicas, nunca a las válidas: la misma pieza no se cuenta dos veces.
 */
export class ReprocessService {
  constructor(
    private readonly reprocesses: ReprocessRepository,
    private readonly verifications: VerificationRepository,
    private readonly orders: OrderDirectory,
    private readonly discs: DiscDirectory,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async register(
    orderId: string,
    procedureId: string,
    input: {
      originalVerificationId: string;
      discId: string;
      pieces: number;
      reason: string;
    },
    createdById: string,
  ): Promise<ReprocessView> {
    const reason = normalizeReprocessReason(input.reason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'El motivo del reproceso es obligatorio (de 3 a 200 caracteres).',
        'REPROCESS_REASON_REQUIRED',
      );
    }
    const target = await this.orders.find(orderId, procedureId);
    if (!target) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (!target.procedure) {
      throw new NotFound(
        'Ese procedimiento no es de esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    const original = await this.verifications.findById(
      input.originalVerificationId,
    );
    if (!original || original.procedureId !== procedureId) {
      throw new NotFound(
        'Ese fresado no es de ese procedimiento.',
        'VERIFICATION_NOT_FOUND',
      );
    }
    if (original.revertedAt !== null) {
      throw new BusinessRuleViolation(
        'Ese fresado se revirtió: no se le pueden agregar reprocesos.',
        'VERIFICATION_REVERTED',
      );
    }
    const disc = await this.discs.find(input.discId);
    if (!disc) throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');

    const problem = findVerificationProblem({
      authorization: target.procedure.authorization,
      everDelivered: disc.everDelivered,
    });
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);

    return toView(
      await this.reprocesses.create({
        orderId,
        procedureId,
        originalVerificationId: original.id,
        discId: disc.id,
        pieces: input.pieces,
        reason,
        createdById,
        createdAt: this.now(),
      }),
    );
  }

  /** Revierte un reproceso (RF-036): se conserva con quién, cuándo y por qué, y deja de contar. Nunca se borra. */
  async revert(
    orderId: string,
    id: string,
    rawReason: string,
    revertedById: string,
  ): Promise<ReprocessView> {
    const reason = normalizeReason(rawReason);
    if (reason === null) throw reasonRequired();
    const found = await this.reprocesses.findById(id);
    if (found?.orderId !== orderId) {
      throw new NotFound(
        'Ese reproceso no es de esa orden.',
        'REPROCESS_NOT_FOUND',
      );
    }
    return toView(
      await this.reprocesses.revert({
        id,
        reason,
        revertedById,
        at: this.now(),
      }),
    );
  }

  /** Todos los reprocesos, vigentes y revertidos, los más recientes primero, con su orden y su procedimiento. */
  async listAll(): Promise<ReprocessListItem[]> {
    const rows = await this.reprocesses.listAll();
    const orders = new Map<string, OrderSnapshot | null>();
    for (const orderId of new Set(rows.map((r) => r.orderId))) {
      orders.set(orderId, await this.orders.get(orderId));
    }
    return rows.flatMap((r) => {
      const order = orders.get(r.orderId);
      if (!order) return [];
      return [
        {
          ...toView(r),
          orderNumber: order.number,
          client: order.client,
          area: order.area,
          workType:
            order.procedures.find((p) => p.id === r.procedureId)?.workType ??
            '',
        },
      ];
    });
  }

  async list(orderId: string): Promise<ReprocessView[]> {
    if (!(await this.orders.get(orderId))) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
    return (await this.reprocesses.listByOrder(orderId)).map(toView);
  }
}
