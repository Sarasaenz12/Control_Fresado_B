import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { dayRange, isValidDay } from '../../../common/time/day-range.js';
import { AuditRepository, type AuditRecord } from './ports.js';

export interface AuditQuery {
  actorId?: string;
  action?: string;
  entity?: string;
  entityId?: string;
  /** Día `AAAA-MM-DD` en la zona del laboratorio, inclusive. */
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export interface AuditView {
  id: string;
  occurredAt: string;
  actorId: string | null;
  /** Nulo = lo hizo el sistema (una sincronización o una tarea), no una persona. */
  actorName: string | null;
  action: string;
  entity: string;
  entityId: string;
  before: AuditRecord['before'];
  after: AuditRecord['after'];
  reason: string | null;
}

/**
 * Consulta filtrable de la bitácora (solo ADMIN). La bitácora es de solo escritura: este servicio no tiene cómo
 * editar ni borrar, y la base de datos rechaza cualquier UPDATE o DELETE sobre ella.
 */
export class AuditService {
  constructor(
    private readonly audit: AuditRepository,
    private readonly timeZone: string,
  ) {}

  async list(
    query: AuditQuery,
  ): Promise<{ items: AuditView[]; total: number }> {
    for (const day of [query.from, query.to]) {
      if (day !== undefined && !isValidDay(day)) {
        throw new BusinessRuleViolation(
          'Las fechas deben ser días válidos (AAAA-MM-DD).',
          'AUDIT_DATE_INVALID',
        );
      }
    }
    if (query.from && query.to && query.from > query.to) {
      throw new BusinessRuleViolation(
        'La fecha inicial no puede ser posterior a la final.',
        'AUDIT_RANGE_INVALID',
      );
    }
    const { items, total } = await this.audit.list({
      actorId: query.actorId,
      action: query.action,
      entity: query.entity,
      entityId: query.entityId,
      from: query.from ? dayRange(query.from, this.timeZone).from : undefined,
      to: query.to ? dayRange(query.to, this.timeZone).to : undefined,
      limit: query.limit,
      offset: query.offset,
    });
    return {
      items: items.map((r) => ({
        ...r,
        occurredAt: r.occurredAt.toISOString(),
      })),
      total,
    };
  }
}
