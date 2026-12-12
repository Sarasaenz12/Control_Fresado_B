import type {
  PurchaseInput,
  ReferenceInfo,
} from '../../domain/inventory-reports.js';
import {
  InventoryReportSource,
  MillingSource,
  type MilledPieces,
  type StockLine,
  type UseRecord,
} from '../ports.js';

export const REFERENCES: ReferenceInfo[] = [
  { id: 'zr', name: '98×18 A2', materialId: 'zirconia', material: 'Zirconio' },
  { id: 'pm', name: '98×20 A1', materialId: 'pmma', material: 'PMMA' },
];

export class FakeInventorySource extends InventoryReportSource {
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
    return Promise.resolve(REFERENCES);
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

export class FakeMillingSource extends MillingSource {
  calls: [Date, Date][] = [];
  constructor(private readonly rows: MilledPieces[] = []) {
    super();
  }
  listValid(from: Date, to: Date) {
    this.calls.push([from, to]);
    return Promise.resolve(this.rows.filter((r) => r.at >= from && r.at < to));
  }
}
