import { ConsolidatedService } from './consolidated.service.js';
import { MillingSource, type MilledPieces } from './ports.js';

class FakeSource extends MillingSource {
  calls: [Date, Date][] = [];
  constructor(private readonly rows: MilledPieces[] = []) {
    super();
  }
  listValid(from: Date, to: Date) {
    this.calls.push([from, to]);
    return Promise.resolve(this.rows.filter((r) => r.at >= from && r.at < to));
  }
}

const row = (at: string, over: Partial<MilledPieces> = {}): MilledPieces => ({
  at: new Date(at),
  material: 'Zirconio',
  procedure: 'Corona',
  area: 'LAB',
  pieces: 2,
  ...over,
});

const service = (rows: MilledPieces[] = []) => {
  const source = new FakeSource(rows);
  return { source, svc: new ConsolidatedService(source, 'America/Bogota') };
};

describe('ConsolidatedService.get', () => {
  it('with no data gives zeros', async () => {
    const report = await service().svc.get('2026-12-01', '2026-12-03');
    expect(report.total).toBe(0);
    expect(report.byDay.map((d) => d.pieces)).toEqual([0, 0, 0]);
  });

  it('counts by the lab day, not the UTC day (a milling at 21:30 Bogotá is that day)', async () => {
    const { svc } = service([
      row('2026-12-12T02:30:00Z'),
      row('2026-12-11T15:00:00Z'),
    ]);
    const report = await svc.get('2026-12-11', '2026-12-11');
    expect(report.total).toBe(4);
    expect(report.byDay).toEqual([{ key: '2026-12-11', pieces: 4 }]);
  });

  it('asks the source for exactly the lab days requested (end of the last day excluded)', async () => {
    const { svc, source } = service();
    await svc.get('2026-12-10', '2026-12-11');
    expect(source.calls[0]).toEqual([
      new Date('2026-12-10T05:00:00Z'),
      new Date('2026-12-12T05:00:00Z'),
    ]);
  });

  it('refuses bad days, a reversed range and a range over a year', async () => {
    const { svc } = service();
    await expect(svc.get('2026-02-30', '2026-03-01')).rejects.toMatchObject({
      code: 'REPORT_DATE_INVALID',
    });
    await expect(svc.get('12-01-2026', '2026-12-02')).rejects.toMatchObject({
      code: 'REPORT_DATE_INVALID',
    });
    await expect(svc.get('2026-12-02', '2026-12-01')).rejects.toMatchObject({
      code: 'REPORT_RANGE_INVALID',
    });
    await expect(svc.get('2026-01-01', '2027-01-02')).rejects.toMatchObject({
      code: 'REPORT_RANGE_TOO_LONG',
    });
    await expect(svc.get('2026-01-01', '2027-01-01')).resolves.toBeDefined();
  });
});
