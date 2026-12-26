import type { CatalogKind } from '../domain/catalog.js';
import { formatSize } from '../domain/size.js';
import { effectiveMinStock, isLowStock } from '../domain/stock.js';
import { CatalogRepository } from './catalog-repository.js';
import { ReferenceRepository } from './reference-repository.js';
import { StockRepository } from './stock-repository.js';

export interface StockFilter {
  materialId?: string;
  colorId?: string;
  diameter?: number;
  height?: number;
  /** Solo las referencias con aviso de stock bajo. */
  onlyLow?: boolean;
}

/** Existencias de una referencia: lo único que sale por la API. */
export interface StockRow {
  referenceId: string;
  /** Medida corta: `98×18 A2`. */
  name: string;
  material: string;
  brand: string;
  discType: string;
  available: number;
  inUse: number;
  retired: number;
  /** El que vale: el propio de la referencia o el general; nulo si no hay ninguno. */
  minStock: number | null;
  /** El mínimo es el general, no uno propio. */
  usesGeneralMin: boolean;
  lowStock: boolean;
}

/** Consulta de existencias por referencia: los discos contados por estado, más el aviso de stock bajo. */
export class StockService {
  constructor(
    private readonly references: ReferenceRepository,
    private readonly stock: StockRepository,
    private readonly catalogs: CatalogRepository,
  ) {}

  async list(filter: StockFilter): Promise<StockRow[]> {
    const [refs, counts, names, general] = await Promise.all([
      this.references.list({
        materialId: filter.materialId,
        colorId: filter.colorId,
      }),
      this.stock.countByReference(),
      this.loadNames(),
      this.stock.getGeneralMinStock(),
    ]);
    const name = (id: string) => names.get(id) ?? '';

    return refs
      .filter(
        (r) =>
          (filter.diameter === undefined || r.diameter === filter.diameter) &&
          (filter.height === undefined || r.height === filter.height),
      )
      .map((r): StockRow => {
        const { available, inUse, retired } = counts.get(r.id) ?? {
          available: 0,
          inUse: 0,
          retired: 0,
        };
        const minStock = effectiveMinStock(r.minStock, general);
        return {
          referenceId: r.id,
          name: formatSize(r.diameter, r.height, name(r.colorId)),
          material: name(r.materialId),
          brand: name(r.brandId),
          discType: name(r.discTypeId),
          available,
          inUse,
          retired,
          minStock,
          usesGeneralMin: r.minStock === null && general !== null,
          lowStock: isLowStock(available, minStock),
        };
      })
      .filter((row) => !filter.onlyLow || row.lowStock)
      .sort(
        (a, b) =>
          a.material.localeCompare(b.material) ||
          a.brand.localeCompare(b.brand) ||
          a.discType.localeCompare(b.discType) ||
          a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
  }

  async generalMinimum() {
    return { minStock: await this.stock.getGeneralMinStock() };
  }

  async setGeneralMinimum(minStock: number | null) {
    await this.stock.setGeneralMinStock(minStock);
    return { minStock };
  }

  private async loadNames() {
    const kinds: CatalogKind[] = ['MATERIAL', 'BRAND', 'DISC_TYPE', 'COLOR'];
    const lists = await Promise.all(
      kinds.map((k) => this.catalogs.list(k, { includeInactive: true })),
    );
    return new Map(lists.flat().map((i) => [i.id, i.name]));
  }
}
