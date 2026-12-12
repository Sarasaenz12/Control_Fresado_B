import {
  daysOfUse,
  inUseReport,
  movementsReport,
  purchasesReport,
  usageTimesReport,
  type PurchaseInput,
  type ReferenceInfo,
  type UseInput,
} from './inventory-reports.js';

const refs = new Map<string, ReferenceInfo>([
  [
    'zr',
    {
      id: 'zr',
      name: '98×18 A2',
      materialId: 'zirconia',
      material: 'Zirconio',
    },
  ],
  ['pm', { id: 'pm', name: '98×20 A1', materialId: 'pmma', material: 'PMMA' }],
]);
const use = (over: Partial<UseInput> = {}): UseInput => ({
  discNumber: '#228',
  referenceId: 'zr',
  recipient: 'Edgar',
  startedOn: '2026-12-01',
  endedOn: null,
  outcome: null,
  ...over,
});
const purchase = (over: Partial<PurchaseInput> = {}): PurchaseInput => ({
  date: '2026-12-02',
  supplier: 'Dental Mayor',
  invoiceNumber: 'F-1',
  items: [{ referenceId: 'zr', quantity: 5 }],
  ...over,
});

describe('daysOfUse', () => {
  it('counts calendar days, 0 when it is delivered and returned the same day', () => {
    expect(daysOfUse('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysOfUse('2026-12-01', '2026-12-04')).toBe(3);
    expect(daysOfUse('2026-12-30', '2027-01-02')).toBe(3);
  });
});

describe('inUseReport', () => {
  it('lists only the open uses, the longest first, with the days so far', () => {
    const uses = [
      use({ discNumber: '#229', startedOn: '2026-12-08' }),
      use({ discNumber: '#228', startedOn: '2026-12-01' }),
      use({
        discNumber: '#200',
        startedOn: '2026-11-01',
        endedOn: '2026-11-05',
        outcome: 'EXHAUSTED',
      }),
    ];
    const { total, items } = inUseReport(uses, refs, '2026-12-10', {});
    expect(total).toBe(2);
    expect(items.map((i) => [i.discNumber, i.days])).toEqual([
      ['#228', 9],
      ['#229', 2],
    ]);
    expect(items[0]).toMatchObject({
      reference: '98×18 A2',
      material: 'Zirconio',
      recipient: 'Edgar',
      since: '2026-12-01',
    });
  });

  it('filters by material and by reference, and gives zero when nothing is in use', () => {
    const uses = [use(), use({ discNumber: 'PM10', referenceId: 'pm' })];
    expect(
      inUseReport(uses, refs, '2026-12-10', { materialId: 'pmma' }).items.map(
        (i) => i.discNumber,
      ),
    ).toEqual(['PM10']);
    expect(
      inUseReport(uses, refs, '2026-12-10', { referenceId: 'zr' }).total,
    ).toBe(1);
    expect(inUseReport([], refs, '2026-12-10', {})).toEqual({
      total: 0,
      items: [],
    });
  });
});

describe('usageTimesReport', () => {
  const closed = [
    use({
      discNumber: '#1',
      startedOn: '2026-12-01',
      endedOn: '2026-12-05',
      outcome: 'EXHAUSTED',
    }),
    use({
      discNumber: '#2',
      startedOn: '2026-12-03',
      endedOn: '2026-12-06',
      outcome: 'REUSABLE',
    }),
    use({
      discNumber: 'PM1',
      referenceId: 'pm',
      startedOn: '2026-12-04',
      endedOn: '2026-12-05',
      outcome: 'EXHAUSTED',
    }),
    use({ discNumber: '#3' }),
  ];

  it('measures finished uses by the day they ended, with averages overall and per material', () => {
    const report = usageTimesReport(closed, refs, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(report.uses).toBe(3);
    expect(report.items.map((i) => [i.discNumber, i.days])).toEqual([
      ['#1', 4],
      ['PM1', 1],
      ['#2', 3],
    ]);
    expect(report.averageDays).toBe(2.7);
    expect(report.byMaterial).toEqual([
      { material: 'PMMA', uses: 1, averageDays: 1 },
      { material: 'Zirconio', uses: 2, averageDays: 3.5 },
    ]);
  });

  it('filters by the day it ended, and gives zeros with no data', () => {
    expect(
      usageTimesReport(closed, refs, {
        from: '2026-12-06',
        to: '2026-12-06',
      }).items.map((i) => i.discNumber),
    ).toEqual(['#2']);
    expect(
      usageTimesReport([], refs, { from: '2026-12-01', to: '2026-12-31' }),
    ).toEqual({ uses: 0, averageDays: 0, byMaterial: [], items: [] });
  });
});

describe('movementsReport', () => {
  it('puts intakes, deliveries and returns in chronological order, intakes first within a day', () => {
    const uses = [
      use({
        discNumber: '#228',
        startedOn: '2026-12-02',
        endedOn: '2026-12-04',
        outcome: 'REUSABLE',
      }),
      use({ discNumber: '#229', startedOn: '2026-12-03' }),
    ];
    const { items, byType, total } = movementsReport([purchase()], uses, refs, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(items.map((i) => [i.date, i.type, i.quantity])).toEqual([
      ['2026-12-02', 'INTAKE', 5],
      ['2026-12-02', 'DELIVERY', 1],
      ['2026-12-03', 'DELIVERY', 1],
      ['2026-12-04', 'RETURN', 1],
    ]);
    expect(items[0]).toMatchObject({
      discNumber: null,
      detail: 'Dental Mayor · F-1',
    });
    expect(items[3]).toMatchObject({
      discNumber: '#228',
      detail: 'Reutilizable',
    });
    expect(byType).toEqual({ INTAKE: 5, DELIVERY: 2, RETURN: 1 });
    expect(total).toBe(4);
  });

  it('applies the day, material and reference filters; zeros with no data', () => {
    const uses = [
      use({ startedOn: '2026-12-02' }),
      use({ referenceId: 'pm', discNumber: 'PM10', startedOn: '2026-12-09' }),
    ];
    expect(
      movementsReport([], uses, refs, {
        from: '2026-12-08',
        to: '2026-12-31',
      }).items.map((i) => i.discNumber),
    ).toEqual(['PM10']);
    expect(
      movementsReport([purchase()], uses, refs, { materialId: 'pmma' }).total,
    ).toBe(1);
    expect(movementsReport([], [], refs, {})).toEqual({
      total: 0,
      byType: { INTAKE: 0, DELIVERY: 0, RETURN: 0 },
      items: [],
    });
  });
});

describe('purchasesReport', () => {
  it('groups by supplier, most discs first, adding up invoices, discs and lines', () => {
    const purchases = [
      purchase(),
      purchase({
        invoiceNumber: 'F-2',
        items: [
          { referenceId: 'zr', quantity: 2 },
          { referenceId: 'pm', quantity: 1 },
        ],
      }),
      purchase({
        supplier: 'Aidite',
        invoiceNumber: 'A-1',
        items: [{ referenceId: 'pm', quantity: 9 }],
      }),
    ];
    const report = purchasesReport(purchases, refs, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(report.invoices).toBe(3);
    expect(report.discs).toBe(17);
    expect(
      report.suppliers.map((s) => [s.supplier, s.invoices, s.discs]),
    ).toEqual([
      ['Aidite', 1, 9],
      ['Dental Mayor', 2, 8],
    ]);
    expect(report.suppliers[1].lines).toEqual([
      { reference: '98×18 A2', material: 'Zirconio', quantity: 7 },
      { reference: '98×20 A1', material: 'PMMA', quantity: 1 },
    ]);
  });

  it('counts only what passes the filters, and gives zeros with no data', () => {
    const purchases = [
      purchase({
        items: [
          { referenceId: 'zr', quantity: 2 },
          { referenceId: 'pm', quantity: 1 },
        ],
      }),
      purchase({ date: '2026-11-01', invoiceNumber: 'F-0' }),
    ];
    const report = purchasesReport(purchases, refs, {
      from: '2026-12-01',
      to: '2026-12-31',
      materialId: 'pmma',
    });
    expect(report).toMatchObject({ invoices: 1, discs: 1 });
    expect(purchasesReport([], refs, {})).toEqual({
      invoices: 0,
      discs: 0,
      suppliers: [],
    });
  });
});
