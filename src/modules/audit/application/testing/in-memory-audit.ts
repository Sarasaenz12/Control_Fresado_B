import {
  AuditRepository,
  type AuditFilter,
  type AuditRecord,
} from '../ports.js';

export class InMemoryAudit extends AuditRepository {
  constructor(public rows: AuditRecord[] = []) {
    super();
  }

  list(filter: AuditFilter) {
    const matches = this.rows
      .filter(
        (r) =>
          (!filter.actorId || r.actorId === filter.actorId) &&
          (!filter.action || r.action === filter.action) &&
          (!filter.entity || r.entity === filter.entity) &&
          (!filter.entityId || r.entityId === filter.entityId) &&
          (!filter.from || r.occurredAt >= filter.from) &&
          (!filter.to || r.occurredAt < filter.to),
      )
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    return Promise.resolve({
      items: matches.slice(filter.offset, filter.offset + filter.limit),
      total: matches.length,
    });
  }
}
