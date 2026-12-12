import {
  buildConsolidated,
  daysBetween,
  type ValidPiece,
} from './consolidated.js';

const piece = (over: Partial<ValidPiece> = {}): ValidPiece => ({
  day: '2026-12-10',
  material: 'Zirconio',
  procedure: 'Corona',
  area: 'LAB',
  pieces: 1,
  ...over,
});

describe('daysBetween', () => {
  it('lists every day, both ends included, across months and leap years', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(daysBetween('2028-02-28', '2028-03-01')).toEqual([
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ]);
    expect(daysBetween('2026-12-10', '2026-12-10')).toEqual(['2026-12-10']);
  });
});

describe('buildConsolidated', () => {
  it('with no data gives zeros: every day, every month and both areas at 0', () => {
    const report = buildConsolidated([], '2026-11-29', '2026-12-02');
    expect(report.total).toBe(0);
    expect(report.byDay.map((d) => d.pieces)).toEqual([0, 0, 0, 0]);
    expect(report.byDay).toHaveLength(4);
    expect(report.byMonth).toEqual([
      { key: '2026-11', pieces: 0 },
      { key: '2026-12', pieces: 0 },
    ]);
    expect(report.byArea).toEqual([
      { key: 'LAB', pieces: 0 },
      { key: 'CLINIC', pieces: 0 },
    ]);
    expect(report.byMaterial).toEqual([]);
    expect(report.byProcedure).toEqual([]);
  });

  it('one count, many groupings: every grouping adds up to the same total', () => {
    const rows = [
      piece({ pieces: 3 }),
      piece({
        pieces: 2,
        material: 'PMMA',
        procedure: 'Provisional',
        area: 'CLINIC',
      }),
      piece({ day: '2026-12-11', pieces: 4 }),
      piece({ day: '2026-12-11', pieces: 1, procedure: 'Apoyo' }),
    ];
    const report = buildConsolidated(rows, '2026-12-09', '2026-12-12');
    const sum = (counts: { pieces: number }[]) =>
      counts.reduce((t, c) => t + c.pieces, 0);
    expect(report.total).toBe(10);
    for (const grouping of [
      report.byDay,
      report.byMonth,
      report.byArea,
      report.byMaterial,
      report.byProcedure,
    ]) {
      expect(sum(grouping)).toBe(10);
    }
  });

  it('groups by day, month, area, material and procedure', () => {
    const rows = [
      piece({ pieces: 3 }),
      piece({
        pieces: 2,
        material: 'PMMA',
        procedure: 'Provisional',
        area: 'CLINIC',
      }),
      piece({ day: '2026-12-11', pieces: 4 }),
      piece({ day: '2027-01-02', pieces: 5 }),
    ];
    const report = buildConsolidated(rows, '2026-12-10', '2027-01-02');
    expect(report.byDay.find((d) => d.key === '2026-12-10')).toEqual({
      key: '2026-12-10',
      pieces: 5,
    });
    expect(report.byDay.find((d) => d.key === '2026-12-12')).toEqual({
      key: '2026-12-12',
      pieces: 0,
    });
    expect(report.byMonth).toEqual([
      { key: '2026-12', pieces: 9 },
      { key: '2027-01', pieces: 5 },
    ]);
    expect(report.byArea).toEqual([
      { key: 'LAB', pieces: 12 },
      { key: 'CLINIC', pieces: 2 },
    ]);
    expect(report.byMaterial).toEqual([
      { key: 'Zirconio', pieces: 12 },
      { key: 'PMMA', pieces: 2 },
    ]);
    expect(report.byProcedure).toEqual([
      { key: 'Corona', pieces: 12 },
      { key: 'Provisional', pieces: 2 },
    ]);
  });

  it('orders open groupings by pieces (most first) and then by name, so the output is stable', () => {
    const rows = [
      piece({ procedure: 'Beta', pieces: 2 }),
      piece({ procedure: 'Alfa', pieces: 2 }),
      piece({ procedure: 'Gamma', pieces: 5 }),
    ];
    expect(
      buildConsolidated(rows, '2026-12-10', '2026-12-10').byProcedure.map(
        (p) => p.key,
      ),
    ).toEqual(['Gamma', 'Alfa', 'Beta']);
  });

  it('ignores rows outside the requested days', () => {
    const rows = [
      piece({ day: '2026-12-09' }),
      piece({ day: '2026-12-10', pieces: 2 }),
      piece({ day: '2026-12-11' }),
    ];
    const report = buildConsolidated(rows, '2026-12-10', '2026-12-10');
    expect(report.total).toBe(2);
    expect(report.byDay).toEqual([{ key: '2026-12-10', pieces: 2 }]);
  });
});
