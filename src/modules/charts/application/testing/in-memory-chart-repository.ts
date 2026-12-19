import { randomUUID } from 'node:crypto';
import type { ChartDraft, SavedChart } from '../../domain/chart.js';
import { ChartRepository } from '../ports.js';

export class InMemoryChartRepository extends ChartRepository {
  private readonly charts = new Map<string, SavedChart>();

  async listByOwner(ownerId: string) {
    return [...this.charts.values()]
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async findOwned(ownerId: string, id: string) {
    const chart = this.charts.get(id);
    return chart?.ownerId === ownerId ? chart : null;
  }

  async create(ownerId: string, draft: ChartDraft, now: Date) {
    const chart: SavedChart = {
      ...draft,
      id: randomUUID(),
      ownerId,
      createdAt: now,
      updatedAt: now,
    };
    this.charts.set(chart.id, chart);
    return chart;
  }

  async update(id: string, draft: ChartDraft, now: Date) {
    const chart = { ...this.charts.get(id)!, ...draft, updatedAt: now };
    this.charts.set(id, chart);
    return chart;
  }

  async delete(id: string) {
    this.charts.delete(id);
  }
}
