import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { normalizeReason } from '../domain/reason.js';
import { reasonRequired } from './reason-required.js';
import {
  assessOrder,
  type LineAssessment,
  type OrderAssessment,
} from '../domain/discrepancies.js';
import {
  areaWarning,
  discAreaOf,
  findVerificationProblem,
  type Area,
} from '../domain/verification.js';
import { DiscDirectory, OrderDirectory } from './directories.js';
import { withOrderLabels, type OrderLabels } from './order-labels.js';
import { ReprocessRepository } from './reprocess-repository.js';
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
  /** Si se revirtió (nulo = vigente): el registro se conserva, pero ya no cuenta. */
  revertedAt: string | null;
  revertedById: string | null;
  revertReason: string | null;
}

/** Un procedimiento con piezas de menos o de más, con su orden: la bandeja de discrepancias. */
export interface DiscrepancyView {
  orderId: string;
  orderNumber: string;
  client: string;
  area: Area;
  procedureId: string;
  workType: string;
  requested: number;
  valid: number;
  /** `valid - requested`: negativo = faltan, positivo = sobran. */
  difference: number;
  discrepancy: NonNullable<LineAssessment['discrepancy']>;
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
  revertedAt: v.revertedAt?.toISOString() ?? null,
  revertedById: v.revertedById,
  revertReason: v.revertReason,
});

/**
 * Camila confirma, por procedimiento y por disco, las piezas fresadas válidas (RF-010). La unidad es la pieza.
 * La advertencia de área no bloquea: queda guardada con la verificación (con las dos áreas) para la auditoría.
 */
export class VerificationService {
  constructor(
    private readonly verifications: VerificationRepository,
    private readonly reprocesses: ReprocessRepository,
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

  /**
   * Revierte una verificación (RF-036): queda marcada con quién, cuándo y por qué, y deja de contar. No se borra ni se
   * edita: la corrección es confirmar de nuevo (el mismo disco vuelve a quedar libre para el procedimiento).
   * Si tiene reprocesos vigentes se revierten primero, para que ninguno quede apuntando a un fresado que ya no cuenta.
   */
  async revert(
    orderId: string,
    id: string,
    rawReason: string,
    revertedById: string,
  ): Promise<VerificationView> {
    const reason = normalizeReason(rawReason);
    if (reason === null) throw reasonRequired();
    const found = await this.verifications.findById(id);
    if (found?.orderId !== orderId) {
      throw new NotFound(
        'Esa verificación no es de esa orden.',
        'VERIFICATION_NOT_FOUND',
      );
    }
    const active = (await this.reprocesses.listByOrder(orderId)).filter(
      (r) => r.originalVerificationId === id && r.revertedAt === null,
    );
    if (active.length > 0) {
      throw new BusinessRuleViolation(
        'Ese fresado tiene reprocesos vigentes: revierte primero los reprocesos.',
        'VERIFICATION_HAS_REPROCESSES',
      );
    }
    return toView(
      await this.verifications.revert({
        id,
        reason,
        revertedById,
        at: this.now(),
      }),
    );
  }

  async list(orderId: string): Promise<VerificationView[]> {
    await this.requireOrder(orderId);
    return (await this.verifications.listByOrder(orderId)).map(toView);
  }

  /**
   * Qué falta y qué sobra en la orden, por procedimiento, y su estado derivado. Se calcula en el momento sobre las
   * verificaciones actuales: no hay discrepancias guardadas que se desfasen.
   */
  async status(orderId: string): Promise<OrderAssessment> {
    const order = await this.requireOrder(orderId);
    const [verified, reprocessed] = await Promise.all([
      this.verifications.listByOrder(orderId),
      this.reprocesses.listByOrder(orderId),
    ]);
    // Lo revertido se conserva y se muestra, pero no cuenta: el estado de la orden sale de lo vigente.
    return assessOrder(
      order.procedures,
      verified.filter((v) => v.revertedAt === null),
      reprocessed.filter((r) => r.revertedAt === null),
    );
  }

  /**
   * Discrepancias de todas las órdenes (RF-012): solo puede haberlas en una orden con verificaciones vigentes, así que se
   * evalúan esas, con la misma regla que el estado de cada orden. Se corrigen solas al confirmar la pieza que faltaba.
   * Por número de orden, la más antigua primero.
   */
  async discrepancies(): Promise<DiscrepancyView[]> {
    const orderIds = [
      ...new Set((await this.verifications.listActive()).map((v) => v.orderId)),
    ];
    const found = await Promise.all(
      orderIds.map(async (orderId) => {
        const [order, assessment] = await Promise.all([
          this.orders.get(orderId),
          this.status(orderId).catch(() => null),
        ]);
        if (!order || !assessment) return [];
        return assessment.lines
          .filter((l) => l.discrepancy !== null)
          .map((l): DiscrepancyView => ({
            orderId: order.id,
            orderNumber: order.number,
            client: order.client,
            area: order.area,
            procedureId: l.procedureId,
            workType: l.workType,
            requested: l.requested,
            valid: l.valid,
            difference: l.difference,
            discrepancy: l.discrepancy!,
          }));
      }),
    );
    return found
      .flat()
      .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
  }

  /** Los fresados hechos con un disco (su ficha), vigentes y revertidos, los más recientes primero, con su orden. */
  async listByDisc(
    discId: string,
  ): Promise<(VerificationView & OrderLabels)[]> {
    if (!(await this.discs.find(discId))) {
      throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');
    }
    return withOrderLabels(
      await this.verifications.listByDisc(discId),
      this.orders,
      toView,
    );
  }

  private async requireOrder(orderId: string) {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return order;
  }
}
