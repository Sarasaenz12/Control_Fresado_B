import type { CatalogKind } from '../domain/catalog.js';
import { formatSize } from '../domain/size.js';
import { CatalogRepository } from './catalog-repository.js';
import {
  InventoryLookup,
  type IntakeSummary,
  type ReferenceInfo,
} from './inventory-lookup.js';
import { IntakeRepository } from './intake-repository.js';
import { ReferenceRepository } from './reference-repository.js';
import { StockService } from './stock.service.js';

/** Lectura del inventario para otros módulos: reutiliza los servicios y puertos del propio módulo. */
export class InventoryLookupService extends InventoryLookup {
  constructor(
    private readonly stockService: StockService,
    private readonly references: ReferenceRepository,
    private readonly intakes: IntakeRepository,
    private readonly catalogs: CatalogRepository,
  ) {
    super();
  }

  async stock(filter: { materialId?: string; referenceId?: string }) {
    const rows = await this.stockService.list({
      materialId: filter.materialId,
    });
    return rows.filter(
      (r) =>
        filter.referenceId === undefined ||
        r.referenceId === filter.referenceId,
    );
  }

  async listReferences(): Promise<ReferenceInfo[]> {
    const [refs, names] = await Promise.all([
      this.references.list({ includeInactive: true }),
      this.names(['MATERIAL', 'COLOR']),
    ]);
    return refs.map((r) => ({
      id: r.id,
      name: formatSize(r.diameter, r.height, names.get(r.colorId) ?? ''),
      materialId: r.materialId,
      material: names.get(r.materialId) ?? '',
    }));
  }

  async listIntakes(from: string, to: string): Promise<IntakeSummary[]> {
    const [intakes, names] = await Promise.all([
      this.intakes.list(),
      this.names(['SUPPLIER']),
    ]);
    return intakes
      .filter((i) => i.date >= from && i.date <= to)
      .map((i) => ({
        date: i.date,
        supplier: names.get(i.supplierId) ?? '',
        invoiceNumber: i.invoiceNumber,
        items: i.items.map(({ referenceId, quantity }) => ({
          referenceId,
          quantity,
        })),
      }));
  }

  private async names(kinds: CatalogKind[]) {
    const lists = await Promise.all(
      kinds.map((k) => this.catalogs.list(k, { includeInactive: true })),
    );
    return new Map(lists.flat().map((i) => [i.id, i.name]));
  }
}
