import { beforeEach, describe, expect, it } from 'vitest';
import { ChartsService } from './charts.service.js';
import { InMemoryChartRepository } from './testing/in-memory-chart-repository.js';

const draft = {
  name: 'Piezas por área',
  metric: 'VALID_PIECES' as const,
  dimension: 'AREA' as const,
  chartType: 'PIE' as const,
};

describe('ChartsService', () => {
  let now: Date;
  let service: ChartsService;
  beforeEach(() => {
    now = new Date('2026-12-19T15:00:00Z');
    service = new ChartsService(new InMemoryChartRepository(), () => now);
  });

  it('cada usuaria ve solo sus gráficas, la más reciente primero', async () => {
    const a = await service.create('camila', draft);
    now = new Date('2026-12-19T16:00:00Z');
    const b = await service.create('camila', { ...draft, name: 'Stock' });
    await service.create('otra', draft);
    expect(a).toMatchObject({ ...draft, id: expect.any(String) });
    expect((await service.list('camila')).map((c) => c.id)).toEqual([
      b.id,
      a.id,
    ]);
    expect(await service.list('otra')).toHaveLength(1);
  });

  it('se edita y se borra; la de otra persona no existe para ella', async () => {
    const c = await service.create('camila', draft);
    now = new Date('2026-12-20T10:00:00Z');
    const edited = await service.update('camila', c.id, {
      name: 'Por material',
      dimension: 'MATERIAL',
    });
    expect(edited).toMatchObject({
      name: 'Por material',
      dimension: 'MATERIAL',
      chartType: 'PIE',
      updatedAt: now,
    });
    await expect(
      service.update('otra', c.id, { name: 'x' }),
    ).rejects.toMatchObject({
      code: 'CHART_NOT_FOUND',
    });
    await expect(service.remove('otra', c.id)).rejects.toMatchObject({
      code: 'CHART_NOT_FOUND',
    });
    await service.remove('camila', c.id);
    expect(await service.list('camila')).toEqual([]);
  });

  it('no acepta una agrupación que la métrica no tiene, tampoco al editar solo una de las dos', async () => {
    await expect(
      service.create('camila', { ...draft, metric: 'AVAILABLE_DISCS' }),
    ).rejects.toMatchObject({ code: 'CHART_INVALID_DIMENSION', status: 422 });
    const c = await service.create('camila', draft);
    await expect(
      service.update('camila', c.id, { metric: 'AVAILABLE_DISCS' }),
    ).rejects.toMatchObject({ code: 'CHART_INVALID_DIMENSION' });
  });
});
