import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  ExportQueue,
  type NewQueuedRow,
  type QueueStatus,
} from '../application/ports.js';

@Injectable()
export class PrismaExportQueue extends ExportQueue {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async knownKeys(since: Date) {
    const rows = await this.prisma.formLogExport.findMany({
      where: { sourceAt: { gte: since } },
      select: { key: true },
    });
    return new Set(rows.map((r) => r.key));
  }

  async enqueue(rows: NewQueuedRow[], now: Date) {
    // La clave única es la idempotencia: una fila ya encolada se ignora, aunque dos corridas coincidan.
    const { count } = await this.prisma.formLogExport.createMany({
      data: rows.map((r) => ({
        key: r.key,
        kind: r.kind,
        cells: r.cells,
        sourceAt: r.sourceAt,
        nextAttemptAt: now,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  async due(now: Date, limit: number) {
    const rows = await this.prisma.formLogExport.findMany({
      where: { sentAt: null, nextAttemptAt: { lte: now } },
      orderBy: [{ sourceAt: 'asc' }, { key: 'asc' }],
      take: limit,
    });
    return rows.map((r) => ({
      key: r.key,
      kind: r.kind,
      cells: r.cells as string[],
      sourceAt: r.sourceAt,
      attempts: r.attempts,
    }));
  }

  async markSent(keys: string[], now: Date) {
    await this.prisma.formLogExport.updateMany({
      where: { key: { in: keys } },
      data: { sentAt: now, lastError: null },
    });
  }

  async markFailed(
    failures: { key: string; nextAttemptAt: Date }[],
    error: string,
  ) {
    await this.prisma.$transaction(
      failures.map((f) =>
        this.prisma.formLogExport.update({
          where: { key: f.key },
          data: {
            attempts: { increment: 1 },
            nextAttemptAt: f.nextAttemptAt,
            lastError: error,
          },
        }),
      ),
    );
  }

  async status(): Promise<QueueStatus> {
    const [pending, sent, oldest, failing] = await Promise.all([
      this.prisma.formLogExport.count({ where: { sentAt: null } }),
      this.prisma.formLogExport.count({ where: { sentAt: { not: null } } }),
      this.prisma.formLogExport.findFirst({
        where: { sentAt: null },
        orderBy: { sourceAt: 'asc' },
        select: { sourceAt: true },
      }),
      this.prisma.formLogExport.findFirst({
        where: { sentAt: null, lastError: { not: null } },
        orderBy: { sourceAt: 'asc' },
        select: { lastError: true },
      }),
    ]);
    return {
      pending,
      sent,
      oldestPendingAt: oldest?.sourceAt ?? null,
      lastError: failing?.lastError ?? null,
    };
  }
}
