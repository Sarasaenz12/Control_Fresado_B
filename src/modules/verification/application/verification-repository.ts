import type { DiscrepancyChange } from '../domain/discrepancies.js';
import type { Area } from '../domain/verification.js';

/** Cambio de discrepancia que se guarda en el historial junto con la verificación o la reversión que lo causa. */
export type DiscrepancyAudit = DiscrepancyChange & { reason: string };

/** Un cambio de discrepancia que ya quedó en el historial, con su fecha. */
export type DiscrepancyEvent = DiscrepancyChange & { at: Date };

export interface VerificationRecord {
  id: string;
  orderId: string;
  procedureId: string;
  discId: string;
  pieces: number;
  discArea: Area | null;
  orderArea: Area;
  areaWarning: boolean;
  verifiedById: string;
  verifiedAt: Date;
  /** Día real de fresado (solo la fecha); nulo si no se sabe. */
  milledOn: Date | null;
  notes: string | null;
  /** Si se revirtió: cuándo, quién y por qué. El registro se conserva; solo deja de contar. */
  revertedAt: Date | null;
  revertedById: string | null;
  revertReason: string | null;
}

export interface RevertInput {
  id: string;
  reason: string;
  revertedById: string;
  at: Date;
  /** Si la reversión cambia la discrepancia del procedimiento, va al historial en la misma transacción. */
  discrepancy?: DiscrepancyAudit | null;
}

export type NewVerification = Omit<
  VerificationRecord,
  'id' | 'revertedAt' | 'revertedById' | 'revertReason'
>;

/** Puerto de persistencia de verificaciones (Prisma en producción, memoria en las pruebas). */
export abstract class VerificationRepository {
  /** Guarda todas o ninguna. Lanza `Conflict` (`VERIFICATION_EXISTS`) si el procedimiento ya se confirmó con un disco. */
  abstract createMany(
    inputs: NewVerification[],
    /** Si juntas cambian la discrepancia del procedimiento, va al historial en la misma transacción. */
    discrepancy?: DiscrepancyAudit | null,
  ): Promise<VerificationRecord[]>;
  abstract findById(id: string): Promise<VerificationRecord | null>;
  /** De la orden, en el orden en que se confirmaron. */
  abstract listByOrder(orderId: string): Promise<VerificationRecord[]>;
  /** Las vigentes (sin revertir) de todas las órdenes. */
  abstract listActive(): Promise<VerificationRecord[]>;
  /** Con qué disco se hizo cada una de esas verificaciones (id de la verificación → id del disco). */
  abstract findDiscIds(ids: string[]): Promise<Map<string, string>>;
  /** Discrepancias que aparecieron o se resolvieron, el cambio más reciente primero. */
  abstract listDiscrepancyEvents(): Promise<DiscrepancyEvent[]>;
  /** Las del disco, vigentes y revertidas, las más recientes primero. */
  abstract listByDisc(discId: string): Promise<VerificationRecord[]>;
  /** Marca como revertida una verificación vigente. Lanza `Conflict` (`ALREADY_REVERTED`) si ya lo estaba. */
  abstract revert(input: RevertInput): Promise<VerificationRecord>;
}
