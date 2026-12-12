import { InventoryReportsService } from './inventory-reports.service.js';
import {
  InventoryReportSource,
  type StockLine,
  type UseRecord,
} from './ports.js';
import type {
  PurchaseInput,
  ReferenceInfo,
} from '../domain/inventory-reports.js';

const REFS: ReferenceInfo[] = [
  { id: 'zr', name: '98×18 A2', materialId: 'zirconia', material: 'Zirconio' },
  { id: 'pm', name: '98×20 A1', materialId: 'pmma', material: 'PMMA' },
];
const line = (
  referenceId: string,
  available: number,
  inUse = 0,
): StockLine => ({
  referenceId,
  name: referenceId,
  material: '',
  brand: '',
  discType: '',
  available,
  inUse,
  retired: 0,
  minStock: null,
  lowStock: false,
});

class FakeSource extends InventoryReportSource {
  constructor(
    private readonly data: {
      stock?: StockLine[];
      purchases?: PurchaseInput[];
      uses?: UseRecord[];
    } = {},
  ) {
    super();
  }
  stock(filter: { materialId?: string; referenceId?: string }) {
    return Promise.resolve(
      (this.data.stock ?? []).filter(
        (s) => !filter.referenceId || s.referenceId === filter.referenceId,
      ),
    );
  }
  references() {
    return Promise.resolve(REFS);
  }
  purchases(from: string, to: string) {
    return Promise.resolve(
      (this.data.purchases ?? []).filter((p) => p.date >= from && p.date <= to),
    );
  }
  uses() {
    return Promise.resolve(this.data.uses ?? []);
  }
}

const NOW = new Date('2026-12-10T15:00:00Z');
const make = (data = {}) =>
  new InventoryReportsService(
    new FakeSource(data),
    'America/Bogota',
    () => NOW,
  );
const use = (over: Partial<UseRecord> = {}): UseRecord => ({
  discNumber: '#228',
  referenceId: 'zr',
  recipient: 'Edgar',
  deliveredAt: new Date('2026-12-02T14:00:00Z'),
  endedOn: null,
  outcome: null,
  ...over,
});
const period = { from: '2026-12-01', to: '2026-12-31' };

describe('InventoryReportsService', () => {
  it('stock: totals add up the references; zeros with no data', async () => {
    const report = await make({
      stock: [line('zr', 3, 1), line('pm', 2)],
    }).stock({});
    expect(report.totals).toEqual({ available: 5, inUse: 1, retired: 0 });
    expect((await make().stock({})).totals).toEqual({
      available: 0,
      inUse: 0,
      retired: 0,
    });
    expect(
      (
        await make({ stock: [line('zr', 3), line('pm', 2)] }).stock({
          referenceId: 'pm',
        })
      ).items,
    ).toHaveLength(1);
  });

  it('inUse: the days so far are counted to today in the lab day, not UTC', async () => {
    // Entregado 2-dic 21:00 en Bogotá (03-dic 02:00 UTC): ese es su día de entrega.
    const report = await make({
      uses: [use({ deliveredAt: new Date('2026-12-03T02:00:00Z') })],
    }).inUse({});
    expect(report.items[0]).toMatchObject({ since: '2026-12-02', days: 8 });
  });

  it('movements, usage times and purchases share the same range rules', async () => {
    const svc = make();
    for (const call of [
      svc.movements.bind(svc),
      svc.usageTimes.bind(svc),
      svc.purchases.bind(svc),
    ]) {
      await expect(
        call({ from: '2026-02-30', to: '2026-03-01' }),
      ).rejects.toMatchObject({ code: 'REPORT_DATE_INVALID' });
      await expect(
        call({ from: '2026-12-02', to: '2026-12-01' }),
      ).rejects.toMatchObject({ code: 'REPORT_RANGE_INVALID' });
      await expect(
        call({ from: '2024-01-01', to: '2026-01-01' }),
      ).rejects.toMatchObject({ code: 'REPORT_RANGE_TOO_LONG' });
    }
  });

  it('movements: the delivery day is the lab day and the filters narrow the result', async () => {
    const svc = make({
      purchases: [
        {
          date: '2026-12-01',
          supplier: 'Dental Mayor',
          invoiceNumber: 'F-1',
          items: [{ referenceId: 'zr', quantity: 3 }],
        },
      ],
      uses: [
        use({ endedOn: '2026-12-05', outcome: 'EXHAUSTED' }),
        use({ discNumber: 'PM10', referenceId: 'pm' }),
      ],
    });
    expect((await svc.movements(period)).byType).toEqual({
      INTAKE: 3,
      DELIVERY: 2,
      RETURN: 1,
    });
    expect(
      (await svc.movements({ ...period, materialId: 'pmma' })).items.map(
        (i) => i.discNumber,
      ),
    ).toEqual(['PM10']);
    expect(
      (
        await svc.movements({
          ...period,
          referenceId: 'zr',
          from: '2026-12-03',
        })
      ).items.map((i) => i.type),
    ).toEqual(['RETURN']);
  });

  it('usageTimes and purchases give zeros with no data', async () => {
    expect(await make().usageTimes(period)).toMatchObject({
      uses: 0,
      averageDays: 0,
      items: [],
    });
    expect(await make().purchases(period)).toEqual({
      invoices: 0,
      discs: 0,
      suppliers: [],
    });
  });
});
