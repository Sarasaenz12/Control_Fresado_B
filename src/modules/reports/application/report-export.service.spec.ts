import type { ExportSheet } from '../domain/export-sheets.js';
import { ConsolidatedService } from './consolidated.service.js';
import { InventoryReportsService } from './inventory-reports.service.js';
import { ExcelExporter } from './ports.js';
import { ReportExportService } from './report-export.service.js';
import {
  FakeInventorySource,
  FakeMillingSource,
} from './testing/fake-report-sources.js';

class CapturingExporter extends ExcelExporter {
  sheets: ExportSheet[] = [];
  build(sheets: ExportSheet[]) {
    this.sheets = sheets;
    return Promise.resolve(Buffer.from('xlsx'));
  }
}

const NOW = new Date('2026-12-10T15:00:00Z');
const TZ = 'America/Bogota';

const setup = () => {
  const exporter = new CapturingExporter();
  const inventory = new InventoryReportsService(
    new FakeInventorySource({
      purchases: [
        {
          date: '2026-12-02',
          supplier: 'Dental Mayor',
          invoiceNumber: 'F-1',
          items: [{ referenceId: 'zr', quantity: 5 }],
        },
      ],
      uses: [
        {
          discNumber: '#228',
          referenceId: 'zr',
          recipient: 'Edgar',
          deliveredAt: new Date('2026-12-03T15:00:00Z'),
          endedOn: null,
          outcome: null,
        },
      ],
    }),
    TZ,
    () => NOW,
  );
  const consolidated = new ConsolidatedService(
    new FakeMillingSource([
      {
        at: new Date('2026-12-03T15:00:00Z'),
        material: 'Zirconio',
        procedure: 'Corona',
        area: 'LAB',
        pieces: 4,
      },
    ]),
    TZ,
  );
  return {
    exporter,
    svc: new ReportExportService(
      consolidated,
      inventory,
      exporter,
      TZ,
      () => NOW,
    ),
  };
};

describe('ReportExportService', () => {
  it('exports the same numbers the screen report gives, with a descriptive file name', async () => {
    const { svc, exporter } = setup();
    const file = await svc.consolidatedReport('2026-12-01', '2026-12-31');
    expect(file).toEqual({
      fileName: 'consolidado_2026-12-01_2026-12-31.xlsx',
      bytes: Buffer.from('xlsx'),
    });
    expect(exporter.sheets[0].rows).toEqual([['2026-12-01', '2026-12-31', 4]]);
  });

  it('names period reports by their days and state reports by today (lab day)', async () => {
    const { svc } = setup();
    const period = { from: '2026-12-01', to: '2026-12-31' };
    expect((await svc.movements(period)).fileName).toBe(
      'movimientos_2026-12-01_2026-12-31.xlsx',
    );
    expect((await svc.usageTimes(period)).fileName).toBe(
      'tiempos-de-uso_2026-12-01_2026-12-31.xlsx',
    );
    expect((await svc.purchases(period)).fileName).toBe(
      'compras_2026-12-01_2026-12-31.xlsx',
    );
    expect((await svc.stock({})).fileName).toBe('existencias_2026-12-10.xlsx');
    expect((await svc.inUse({})).fileName).toBe(
      'discos-en-uso_2026-12-10.xlsx',
    );
  });

  it('applies the same filters and the same validation as the screen reports', async () => {
    const { svc, exporter } = setup();
    await svc.movements({
      from: '2026-12-01',
      to: '2026-12-31',
      materialId: 'pmma',
    });
    expect(exporter.sheets[0].rows).toEqual([]);
    await expect(
      svc.purchases({ from: '2026-12-02', to: '2026-12-01' }),
    ).rejects.toMatchObject({ code: 'REPORT_RANGE_INVALID' });
    await expect(
      svc.consolidatedReport('2026-02-30', '2026-03-01'),
    ).rejects.toMatchObject({ code: 'REPORT_DATE_INVALID' });
  });
});
