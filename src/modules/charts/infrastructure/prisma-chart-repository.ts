import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { ChartDraft, SavedChart } from '../domain/chart.js';
import { ChartRepository } from '../application/ports.js';

@Injectable()
export class PrismaChartRepository extends ChartRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  listByOwner(ownerId: string): Promise<SavedChart[]> {
    return this.prisma.savedChart.findMany({
      where: { ownerId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  findOwned(ownerId: string, id: string): Promise<SavedChart | null> {
    return this.prisma.savedChart.findFirst({ where: { id, ownerId } });
  }

  create(ownerId: string, draft: ChartDraft, now: Date): Promise<SavedChart> {
    return this.prisma.savedChart.create({
      data: { ...draft, ownerId, createdAt: now, updatedAt: now },
    });
  }

  update(id: string, draft: ChartDraft, now: Date): Promise<SavedChart> {
    return this.prisma.savedChart.update({
      where: { id },
      data: { ...draft, updatedAt: now },
    });
  }

  async delete(id: string) {
    await this.prisma.savedChart.delete({ where: { id } });
  }
}
