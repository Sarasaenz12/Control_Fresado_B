import { buildConsolidated } from './consolidated.js';
import {
  consolidatedSheets,
  inUseSheets,
  movementsSheets,
  purchasesSheets,
  stockSheets,
  usageTimesSheets,
} from './export-sheets.js';
import { purchasesReport, usageTimesReport } from './inventory-reports.js';

const widthsMatch = (sheets: { headers: string[]; rows: unknown[][] }[]) =>
  sheets.every((s) => s.rows.every((r) => r.length === s.headers.length));

describe('export sheets', () => {
  it('consolidated: a summary and one sheet per grouping, with the same numbers and Spanish area names', () => {
    const report = buildConsolidated(
      [
        {
          day: '2026-12-10',
          material: 'Zirconio',
          procedure: 'Corona',
          area: 'CLINIC',
          pieces: 3,
        },
      ],
      '2026-12-09',
      '2026-12-10',
    );
    const sheets = consolidatedSheets(report);
    expect(sheets.map((s) => s.name)).toEqual([
      'Resumen',
      'Por día',
      'Por mes',
      'Por área',
      'Por material',
      'Por procedimiento',
    ]);
    expect(sheets[0].rows).toEqual([['2026-12-09', '2026-12-10', 3]]);
    expect(sheets[1].rows).toEqual([
      ['2026-12-09', 0],
      ['2026-12-10', 3],
    ]);
    expect(sheets[3].rows).toEqual([
      ['Laboratorio', 0],
      ['Clínica', 3],
    ]);
    expect(widthsMatch(sheets)).toBe(true);
  });

  it('with no data the sheets keep their headers and the zeros', () => {
    const sheets = consolidatedSheets(
      buildConsolidated([], '2026-12-10', '2026-12-10'),
    );
    expect(sheets[0].rows).toEqual([['2026-12-10', '2026-12-10', 0]]);
    expect(sheets[4].rows).toEqual([]);
    expect(purchasesSheets({ suppliers: [] }).map((s) => s.rows)).toEqual([
      [],
      [],
    ]);
  });

  it('inventory sheets: blanks for a missing disc number, a total row for stock, readable labels', () => {
    const stock = stockSheets({
      totals: { available: 3, inUse: 1, retired: 0 },
      items: [
        {
          name: '98×18 A2',
          material: 'Zirconio',
          brand: 'Aidite',
          discType: 'Multicapa',
          available: 3,
          inUse: 1,
          retired: 0,
          minStock: null,
          lowStock: false,
        },
      ],
    });
    expect(stock[0].rows).toEqual([
      ['Zirconio', 'Aidite', 'Multicapa', '98×18 A2', 3, 1, 0, '', 'No'],
      ['Total', '', '', '', 3, 1, 0, '', ''],
    ]);

    const movements = movementsSheets({
      items: [
        {
          date: '2026-12-10',
          type: 'INTAKE',
          discNumber: null,
          reference: '98×18 A2',
          material: 'Zirconio',
          quantity: 5,
          detail: 'Dental Mayor · F-1',
        },
      ],
    });
    expect(movements[0].rows).toEqual([
      [
        '2026-12-10',
        'Ingreso',
        '',
        'Zirconio',
        '98×18 A2',
        5,
        'Dental Mayor · F-1',
      ],
    ]);

    const inUse = inUseSheets({
      items: [
        {
          discNumber: '#228',
          reference: '98×18 A2',
          material: 'Zirconio',
          recipient: 'Edgar',
          since: '2026-12-01',
          days: 9,
        },
      ],
    });
    expect(inUse[0].rows).toEqual([
      ['#228', 'Zirconio', '98×18 A2', 'Edgar', '2026-12-01', 9],
    ]);
  });

  it('usage times and purchases: detail plus summary sheets that agree with each other', () => {
    const refs = new Map([
      [
        'zr',
        { id: 'zr', name: '98×18 A2', materialId: 'z', material: 'Zirconio' },
      ],
    ]);
    const usage = usageTimesSheets(
      usageTimesReport(
        [
          {
            discNumber: '#1',
            referenceId: 'zr',
            recipient: 'Edgar',
            startedOn: '2026-12-01',
            endedOn: '2026-12-05',
            outcome: 'REUSABLE',
          },
        ],
        refs,
        {},
      ),
    );
    expect(usage[0].rows).toEqual([
      [
        '#1',
        'Zirconio',
        '98×18 A2',
        'Edgar',
        '2026-12-01',
        '2026-12-05',
        4,
        'Reutilizable',
      ],
    ]);
    expect(usage[1].rows).toEqual([
      ['Todos', 1, 4],
      ['Zirconio', 1, 4],
    ]);

    const purchases = purchasesSheets(
      purchasesReport(
        [
          {
            date: '2026-12-02',
            supplier: 'Dental Mayor',
            invoiceNumber: 'F-1',
            items: [{ referenceId: 'zr', quantity: 5 }],
          },
        ],
        refs,
        {},
      ),
    );
    expect(purchases[0].rows).toEqual([['Dental Mayor', 1, 5]]);
    expect(purchases[1].rows).toEqual([
      ['Dental Mayor', 'Zirconio', '98×18 A2', 5],
    ]);
    expect(widthsMatch([...usage, ...purchases])).toBe(true);
  });
});
