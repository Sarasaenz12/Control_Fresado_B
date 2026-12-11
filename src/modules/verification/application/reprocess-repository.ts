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
}

export type NewReprocess = Omit<ReprocessRecord, 'id'>;

/** Puerto de persistencia de reprocesos (Prisma en producción, memoria en las pruebas). */
export abstract class ReprocessRepository {
  abstract create(input: NewReprocess): Promise<ReprocessRecord>;
  /** De la orden, en el orden en que se registraron. */
  abstract listByOrder(orderId: string): Promise<ReprocessRecord[]>;
}
