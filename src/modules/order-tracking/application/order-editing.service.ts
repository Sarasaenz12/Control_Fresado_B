import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type {
  OrderEditing,
  OrdersLookup,
  WorkDto,
} from '../../orders/index.js';
import type { ProductionLookup } from '../../production/index.js';
import type { VerificationLookup } from '../../verification/index.js';
import {
  findEditProblem,
  findRemoveProblem,
  type WorkProblem,
} from '../domain/work-rules.js';

const reject = (problem: WorkProblem | null) => {
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
};

/**
 * Recepción o Camila cambian los trabajos de una orden. Aquí se revisa si todavía se puede, según producción y los discos;
 * la orden la escribe su módulo.
 */
export class OrderEditingService {
  constructor(
    private readonly orders: OrdersLookup,
    private readonly editing: OrderEditing,
    private readonly production: ProductionLookup,
    private readonly verifications: VerificationLookup,
  ) {}

  add(orderId: string, work: WorkDto) {
    return this.editing.addWork(orderId, work);
  }

  async edit(orderId: string, procedureId: string, work: WorkDto) {
    const progress = (await this.production.progress()).get(procedureId);
    reject(findEditProblem(progress?.state ?? 'RECEIVED'));
    return this.editing.editWork(
      orderId,
      procedureId,
      work,
      progress?.state === 'IN_PRODUCTION' ? progress.since : null,
    );
  }

  async remove(orderId: string, procedureId: string) {
    const order = await this.orders.findById(orderId);
    if (!order?.procedures.some((p) => p.id === procedureId)) {
      throw new NotFound(
        'Ese trabajo no existe en la orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    const [progress, withDisc] = await Promise.all([
      this.production.progress(),
      this.verifications.validPieces(),
    ]);
    reject(
      findRemoveProblem({
        state: progress.get(procedureId)?.state ?? 'RECEIVED',
        withDisc: withDisc.get(procedureId) ?? 0,
        works: order.procedures.length,
      }),
    );
    return this.editing.removeWork(orderId, procedureId);
  }
}
