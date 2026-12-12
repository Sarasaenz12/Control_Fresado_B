import type { AuditData } from '../domain/audit-entry.js';

export interface AuditRecord {
  id: string;
  occurredAt: Date;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entity: string;
  entityId: string;
  before: AuditData | null;
  after: AuditData | null;
  reason: string | null;
}

export interface AuditFilter {
  actorId?: string;
  action?: string;
  entity?: string;
  entityId?: string;
  /** `occurredAt >= from` y `< to`. */
  from?: Date;
  to?: Date;
  limit: number;
  offset: number;
}

/** Consulta de la bitácora. Solo lectura: la escritura es `writeAudit`, dentro de la transacción de cada cambio. */
export abstract class AuditRepository {
  /** Más recientes primero. */
  abstract list(
    filter: AuditFilter,
  ): Promise<{ items: AuditRecord[]; total: number }>;
}
