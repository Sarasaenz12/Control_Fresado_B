import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { localDay } from '../../../common/time/day-range.js';
import { normalizeReason } from '../domain/reason.js';
import { reasonRequired } from './reason-required.js';
import {
  refuse,
  verifiableDisc,
  type MillingEntry,
} from './verifiable-disc.js';
import {
  assessOrder,
  discrepancyChange,
  type LineAssessment,
  type OrderAssessment,
  type OrderVerificationStatus,
} from '../domain/discrepancies.js';
import {
  areaWarning,
  discAreaOf,
  findFutureMilling,
  findRepeatedDisc,
  type Area,
  type Authorization,
} from '../domain/verification.js';
import { DiscDirectory, OrderDirectory } from './directories.js';
import { withOrderLabels, type OrderLabels } from './order-labels.js';
import { ReprocessRepository } from './reprocess-repository.js';
import {
  VerificationRepository,
  type VerificationRecord,
  type DiscrepancyEvent,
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
  /** Día real de fresado (`AAAA-MM-DD`); nulo si no se sabe. */
  milledOn: string | null;
  notes: string | null;
  /** Si se revirtió (nulo = vigente): el registro se conserva, pero ya no cuenta. */
  revertedAt: string | null;
  revertedById: string | null;
  revertReason: string | null;
}

/** Con qué discos se fresó un procedimiento y cuántas piezas válidas salieron de cada uno. */
export interface MillingInput {
  entries: MillingEntry[];
  /** `AAAA-MM-DD`; sin él, no se sabe cuándo se fresó. */
  milledOn?: string | null;
  notes?: string;
}

const ORDER_VERIFICATION_STATUSES: OrderVerificationStatus[] = [
  'PENDING',
  'PARTIAL',
  'DISCREPANCIES',
  'COMPLETE',
  'NOT_REQUIRED',
];
/** Lo que aún falta por verificar: sin empezar o a medias. */
const TO_VERIFY: OrderVerificationStatus[] = ['PENDING', 'PARTIAL'];

/** El resumen de verificación de todas las órdenes (Inicio). */
export interface VerificationOverview {
  counts: Record<OrderVerificationStatus, number>;
  toVerify: {
    orderId: string;
    orderNumber: string;
    client: string;
    area: Area;
    receivedAt: string;
    status: OrderVerificationStatus;
    requested: number;
    valid: number;
    percent: number;
  }[];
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
  /** Cuándo apareció; nulo si no quedó en el historial (por ejemplo, al cambiar las piezas de la orden). */
  detectedAt: string | null;
}

/** Una discrepancia que ya se corrigió, con las cantidades que tenía. */
export interface ResolvedDiscrepancyView extends DiscrepancyView {
  resolvedAt: string;
}

/** Cuándo apareció la discrepancia de un trabajo: su último cambio (la lista va del más reciente al más antiguo). */
function detectionOf(events: DiscrepancyEvent[], procedureId: string) {
  const last = events.find((e) => e.procedureId === procedureId);
  return last?.action === 'DISCREPANCY_DETECTED' ? last.at.toISOString() : null;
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
  milledOn: v.milledOn?.toISOString().slice(0, 10) ?? null,
  notes: v.notes,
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
    /** Zona horaria del laboratorio: en ella se cuenta el día de fresado. */
    private readonly timeZone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Un solo disco, sin fecha ni observaciones. */
  async verify(
    orderId: string,
    procedureId: string,
    entry: MillingEntry,
    verifiedById: string,
  ): Promise<VerificationView> {
    const [view] = await this.verifyMany(
      orderId,
      procedureId,
      { entries: [entry] },
      verifiedById,
    );
    return view;
  }

  /** Todos los discos con que se fresó un procedimiento, de una vez: se guardan todos o ninguno. */
  async verifyMany(
    orderId: string,
    procedureId: string,
    input: MillingInput,
    verifiedById: string,
  ): Promise<VerificationView[]> {
    const target = await this.orders.find(orderId, procedureId);
    if (!target) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    if (!target.procedure) {
      throw new NotFound(
        'Ese procedimiento no es de esa orden.',
        'PROCEDURE_NOT_FOUND',
      );
    }
    const { entries } = input;
    const milledOn = input.milledOn ?? null;
    const now = this.now();
    refuse(findRepeatedDisc(entries.map((e) => e.discId)));
    refuse(findFutureMilling(milledOn, localDay(now, this.timeZone)));
    const { authorization } = target.procedure;
    const discs = await Promise.all(
      entries.map((e) => verifiableDisc(this.discs, e.discId, authorization)),
    );
    const discrepancy = await this.discrepancyAudit(
      orderId,
      procedureId,
      (active) => [
        ...active,
        ...entries.map((e) => ({ procedureId, pieces: e.pieces })),
      ],
      'Automática: al confirmar piezas fresadas.',
    );
    const created = await this.verifications.createMany(
      entries.map(({ pieces }, i) => {
        const discArea = discAreaOf(discs[i].series);
        return {
          orderId,
          procedureId,
          discId: discs[i].id,
          pieces,
          discArea,
          orderArea: target.orderArea,
          areaWarning: areaWarning(discArea, target.orderArea),
          verifiedById,
          verifiedAt: now,
          milledOn: milledOn === null ? null : new Date(milledOn),
          notes: input.notes?.trim() || null,
        };
      }),
      discrepancy,
    );
    return created.map(toView);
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
    const discrepancy = await this.discrepancyAudit(
      orderId,
      found.procedureId,
      (active) => active.filter((v) => v.id !== id),
      'Automática: al revertir un fresado.',
    );
    return toView(
      await this.verifications.revert({
        id,
        reason,
        revertedById,
        at: this.now(),
        discrepancy,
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
   * Discrepancias de todas las órdenes (RF-012), con la misma regla que el estado de cada orden. Se corrigen solas al
   * confirmar la pieza que faltaba. Por número de orden, la más antigua primero.
   */
  async discrepancies(): Promise<DiscrepancyView[]> {
    const [all, events] = await Promise.all([
      this.assessAll(),
      this.verifications.listDiscrepancyEvents(),
    ]);
    return all
      .flatMap(({ order, assessment }) =>
        assessment.lines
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
            detectedAt: detectionOf(events, l.procedureId),
          })),
      )
      .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
  }

  /**
   * Las que ya se corrigieron, según el historial, la más reciente primero. Una que se corrigió y volvió a aparecer sale
   * también entre las abiertas; las de trabajos que ya no están en su orden se omiten.
   */
  async resolvedDiscrepancies(): Promise<ResolvedDiscrepancyView[]> {
    const [orders, events] = await Promise.all([
      this.orders.listAll(),
      this.verifications.listDiscrepancyEvents(),
    ]);
    const works = new Map(
      orders.flatMap((order) =>
        order.procedures.map((p) => [p.id, { order, p }] as const),
      ),
    );
    return events.flatMap(({ action, procedureId, before, at }, i) => {
      const work = works.get(procedureId);
      if (action !== 'DISCREPANCY_RESOLVED' || !work || !before.discrepancy)
        return [];
      return [
        {
          orderId: work.order.id,
          orderNumber: work.order.number,
          client: work.order.client,
          area: work.order.area,
          procedureId,
          workType: work.p.workType,
          requested: before.requested,
          valid: before.valid,
          difference: before.difference,
          discrepancy: before.discrepancy,
          detectedAt: detectionOf(events.slice(i + 1), procedureId),
          resolvedAt: at.toISOString(),
        },
      ];
    });
  }

  /**
   * Resumen para el Inicio: cuántas órdenes hay en cada estado de verificación y cuáles faltan por verificar (sin
   * empezar o a medias), la más reciente primero.
   */
  async overview(): Promise<VerificationOverview> {
    const all = await this.assessAll();
    const counts = Object.fromEntries(
      ORDER_VERIFICATION_STATUSES.map((s) => [
        s,
        all.filter((a) => a.assessment.status === s).length,
      ]),
    ) as VerificationOverview['counts'];
    const toVerify = all
      .filter(({ assessment: a }) => TO_VERIFY.includes(a.status))
      .sort(
        (a, b) => b.order.receivedAt.getTime() - a.order.receivedAt.getTime(),
      )
      .map(({ order, assessment: a }) => ({
        orderId: order.id,
        orderNumber: order.number,
        client: order.client,
        area: order.area,
        receivedAt: order.receivedAt.toISOString(),
        status: a.status,
        requested: a.progress.requested,
        valid: a.progress.valid,
        percent: a.progress.percent,
      }));
    return { counts, toVerify };
  }

  /** Evalúa todas las órdenes de una vez con lo vigente (tres lecturas, sin pedir orden por orden). */
  private async assessAll() {
    const [orders, verified, reprocessed] = await Promise.all([
      this.orders.listAll(),
      this.verifications.listActive(),
      this.reprocesses.listAll(),
    ]);
    const byOrder = <R extends { orderId: string }>(rows: R[]) => {
      const map = new Map<string, R[]>();
      for (const row of rows) {
        map.set(row.orderId, [...(map.get(row.orderId) ?? []), row]);
      }
      return map;
    };
    const v = byOrder(verified);
    const r = byOrder(reprocessed.filter((x) => x.revertedAt === null));
    return orders.map((order) => ({
      order,
      assessment: assessOrder(
        order.procedures,
        v.get(order.id) ?? [],
        r.get(order.id) ?? [],
      ),
    }));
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

  /**
   * La discrepancia no se guarda (se calcula), así que su historial sale de comparar la línea del procedimiento antes
   * y después del cambio. Se calcula justo antes de escribir: es un rastro informativo, no un candado.
   */
  private async discrepancyAudit(
    orderId: string,
    procedureId: string,
    apply: (
      active: { id?: string; procedureId: string; pieces: number }[],
    ) => { procedureId: string; pieces: number }[],
    reason: string,
  ) {
    const order = await this.requireOrder(orderId);
    const [verified, reprocessed] = await Promise.all([
      this.verifications.listByOrder(orderId),
      this.reprocesses.listByOrder(orderId),
    ]);
    const active = verified.filter((v) => v.revertedAt === null);
    const rework = reprocessed.filter((r) => r.revertedAt === null);
    const line = (vs: { procedureId: string; pieces: number }[]) =>
      assessOrder(order.procedures, vs, rework).lines.find(
        (l) => l.procedureId === procedureId,
      );
    const before = line(active);
    const after = line(apply(active));
    const change = before && after ? discrepancyChange(before, after) : null;
    return change ? { ...change, reason } : null;
  }

  private async requireOrder(orderId: string) {
    const order = await this.orders.get(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return order;
  }
}
