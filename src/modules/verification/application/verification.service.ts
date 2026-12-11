import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  areaWarning,
  discAreaOf,
  findVerificationProblem,
  type Area,
} from '../domain/verification.js';
import { DiscDirectory, OrderDirectory } from './directories.js';
import {
  VerificationRepository,
  type VerificationRecord,
} from './verification-repository.js';

/** Lo único que sale por la API de una verificación. */
export interface VerificationView {
  id: string;
  orderId: string;
  procedureId: string;
  /** Id interno y estable del disco (la pantalla muestra su número). */
  discId: string;
  pieces: number;
  /** Para quién se pidió el disco (null si no se sabe) y área de la orden: los reportes cuentan por esta última. */
  discArea: Area | null;
  orderArea: Area;
  areaWarning: boolean;
  verifiedById: string;
  verifiedAt: string;
}

const toView = (v: VerificationRecord): VerificationView => ({
  id: v.id,
  orderId: v.orderId,
  procedureId: v.procedureId,
  discId: v.discId,
  pieces: v.pieces,
  discArea: v.discArea,
  orderArea: v.orderArea,
  areaWarning: v.areaWarning,
  verifiedById: v.verifiedById,
  verifiedAt: v.verifiedAt.toISOString(),
});

/**
 * Camila confirma, por procedimiento y por disco, las piezas fresadas válidas (RF-010). La unidad es la pieza.
 * La advertencia de área no bloquea: queda guardada con la verificación (con las dos áreas) para la auditoría.
 */
export class VerificationService {
  constructor(
    private readonly verifications: VerificationRepository,
    private readonly orders: OrderDirectory,
    private readonly discs: DiscDirectory,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async verify(
    orderId: string,
    procedureId: string,
    input: { discId: string; pieces: number },
    verifiedById: string,
  ): Promise<VerificationView> {
    const target = await this.orders.find(orderId, procedureId);
    if (!target) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (!target.procedure) {
      throw new NotFound(
        'Ese procedimiento no es de esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    const disc = await this.discs.find(input.discId);
    if (!disc) throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');

    const problem = findVerificationProblem({
      authorization: target.procedure.authorization,
      everDelivered: disc.everDelivered,
    });
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);

    const discArea = discAreaOf(disc.series);
    return toView(
      await this.verifications.create({
        orderId,
        procedureId,
        discId: disc.id,
        pieces: input.pieces,
        discArea,
        orderArea: target.orderArea,
        areaWarning: areaWarning(discArea, target.orderArea),
        verifiedById,
        verifiedAt: this.now(),
      }),
    );
  }

  async list(orderId: string): Promise<VerificationView[]> {
    if (!(await this.orders.exists(orderId))) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
    return (await this.verifications.listByOrder(orderId)).map(toView);
  }
}
