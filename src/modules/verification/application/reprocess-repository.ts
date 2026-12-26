import type { RevertInput } from './verification-repository.js';

export interface ReprocessRecord {
  id: string;
  orderId: string;
  procedureId: string;
  /** El fresado original que se rehízo: queda intacto. */
  originalVerificationId: string;
  /** Disco con el que se rehízo (puede ser otro). */
  discId: string;
  pieces: number;
  reason: string;
  createdById: string;
  createdAt: Date;
  /** Si se revirtió: cuándo, quién y por qué. El registro se conserva; solo deja de contar. */
  revertedAt: Date | null;
  revertedById: string | null;
  revertReason: string | null;
}

export type NewReprocess = Omit<
  ReprocessRecord,
  'id' | 'revertedAt' | 'revertedById' | 'revertReason'
>;

/** Puerto de persistencia de reprocesos (Prisma en producción, memoria en las pruebas). */
export abstract class ReprocessRepository {
  /** Guarda todos o ninguno. */
  abstract createMany(inputs: NewReprocess[]): Promise<ReprocessRecord[]>;
  /** De la orden, en el orden en que se registraron. */
  abstract listByOrder(orderId: string): Promise<ReprocessRecord[]>;
  /** Todos, vigentes y revertidos, los más recientes primero. */
  abstract listAll(): Promise<ReprocessRecord[]>;
  /** Los hechos con el disco, vigentes y revertidos, los más recientes primero. */
  abstract listByDisc(discId: string): Promise<ReprocessRecord[]>;
  abstract findById(id: string): Promise<ReprocessRecord | null>;
  /** Marca como revertido un reproceso vigente. Lanza `Conflict` (`ALREADY_REVERTED`) si ya lo estaba. */
  abstract revert(input: RevertInput): Promise<ReprocessRecord>;
}
