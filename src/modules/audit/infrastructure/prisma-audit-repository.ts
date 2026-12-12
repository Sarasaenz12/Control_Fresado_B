import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  AuditRepository,
  type AuditFilter,
  type AuditRecord,
} from '../application/ports.js';
import type { AuditData } from '../domain/audit-entry.js';

@Injectable()
export class PrismaAuditRepository extends AuditRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filter: AuditFilter) {
    const where: Prisma.AuditEntryWhereInput = {
      actorId: filter.actorId,
      action: filter.action,
      entity: filter.entity,
      entityId: filter.entityId,
      occurredAt:
        filter.from || filter.to
          ? { gte: filter.from, lt: filter.to }
          : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditEntry.findMany({
        where,
        // Solo se lee el nombre del autor para mostrarlo: nunca el resto de su fila.
        include: { actor: { select: { name: true } } },
        orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
        take: filter.limit,
        skip: filter.offset,
      }),
      this.prisma.auditEntry.count({ where }),
    ]);
    const items = rows.map((r): AuditRecord => ({
      id: r.id,
      occurredAt: r.occurredAt,
      actorId: r.actorId,
      actorName: r.actor?.name ?? null,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      before: r.before as AuditData | null,
      after: r.after as AuditData | null,
      reason: r.reason,
    }));
    return { items, total };
  }
}
