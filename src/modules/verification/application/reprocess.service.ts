import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { normalizeReprocessReason } from '../domain/reprocess.js';
import { normalizeReason } from '../domain/reason.js';
import { reasonRequired } from './reason-required.js';
import {
  refuse,
  verifiableDisc,
  type MillingEntry,
} from './verifiable-disc.js';
import { findRepeatedDisc } from '../domain/verification.js';
import { DiscDirectory, OrderDirectory } from './directories.js';
import {
  ReprocessRepository,
  type ReprocessRecord,
} from './reprocess-repository.js';
import { VerificationRepository } from './verification-repository.js';
import { withOrderLabels, type OrderLabels } from './order-labels.js';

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

/** Qué fresado se rehízo, por qué, y con qué discos. */
export interface ReprocessInput {
  originalVerificationId: string;
  reason: string;
  entries: MillingEntry[];
}

/** Un reproceso con su orden y su procedimiento, para las listas de varias órdenes. */
export type ReprocessListItem = ReprocessView &
  OrderLabels & {
    /** Disco del fresado que se repitió. */
    originalDiscId: string | null;
  };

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

  /** Con un solo disco. */
  async register(
    orderId: string,
    procedureId: string,
    {
      discId,
      pieces,
      ...input
    }: Omit<ReprocessInput, 'entries'> & MillingEntry,
    createdById: string,
  ): Promise<ReprocessView> {
    const [view] = await this.registerMany(
      orderId,
      procedureId,
      { ...input, entries: [{ discId, pieces }] },
      createdById,
    );
    return view;
  }

  /** Con uno o varios discos, de una vez: se guardan todos o ninguno. */
  async registerMany(
    orderId: string,
    procedureId: string,
    input: ReprocessInput,
    createdById: string,
  ): Promise<ReprocessView[]> {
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
    const { entries } = input;
    refuse(findRepeatedDisc(entries.map((e) => e.discId)));
    const { authorization } = target.procedure;
    await Promise.all(
      entries.map((e) => verifiableDisc(this.discs, e.discId, authorization)),
    );
    const createdAt = this.now();
    const created = await this.reprocesses.createMany(
      entries.map(({ discId, pieces }) => ({
        orderId,
        procedureId,
        originalVerificationId: original.id,
        discId,
        pieces,
        reason,
        createdById,
        createdAt,
      })),
    );
    return created.map(toView);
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
    return this.toListItems(await this.reprocesses.listAll());
  }

  /** Los reprocesos hechos con un disco (su ficha), los más recientes primero, con su orden. */
  async listByDisc(discId: string): Promise<ReprocessListItem[]> {
    return this.toListItems(await this.reprocesses.listByDisc(discId));
  }

  private async toListItems(rows: ReprocessRecord[]) {
    const discs = await this.verifications.findDiscIds([
      ...new Set(rows.map((r) => r.originalVerificationId)),
    ]);
    return withOrderLabels(rows, this.orders, (r) => ({
      ...toView(r),
      originalDiscId: discs.get(r.originalVerificationId) ?? null,
    }));
  }

  async list(orderId: string): Promise<ReprocessView[]> {
    if (!(await this.orders.get(orderId))) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
    return (await this.reprocesses.listByOrder(orderId)).map(toView);
  }
}
