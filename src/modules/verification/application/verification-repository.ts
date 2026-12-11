import type { Area } from '../domain/verification.js';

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
}

export type NewVerification = Omit<VerificationRecord, 'id'>;

/** Puerto de persistencia de verificaciones (Prisma en producción, memoria en las pruebas). */
export abstract class VerificationRepository {
  /** Lanza `Conflict` (`VERIFICATION_EXISTS`) si ese procedimiento ya se confirmó con ese disco. */
  abstract create(input: NewVerification): Promise<VerificationRecord>;
  abstract findById(id: string): Promise<VerificationRecord | null>;
  /** De la orden, en el orden en que se confirmaron. */
  abstract listByOrder(orderId: string): Promise<VerificationRecord[]>;
}
