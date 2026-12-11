import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { normalizeReprocessReason } from '../domain/reprocess.js';
import { findVerificationProblem } from '../domain/verification.js';
import { DiscDirectory, OrderDirectory } from './directories.js';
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

  async list(orderId: string): Promise<ReprocessView[]> {
    if (!(await this.orders.get(orderId))) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
    return (await this.reprocesses.listByOrder(orderId)).map(toView);
  }
}
