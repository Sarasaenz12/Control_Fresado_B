import type { Grid } from '../../domain/inventory-import.js';
import { SpreadsheetReader } from '../spreadsheet-reader.js';
import type { AttachmentMeta } from '../../domain/attachment.js';
import { InMemoryFileStorage } from '../../../../common/storage/testing/in-memory-file-storage.js';

/** Alias histórico de las pruebas de inventario. */
export { InMemoryFileStorage as InMemoryStorage };
import { StockRepository, type StockCount } from '../stock-repository.js';
import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  IntakeRepository,
  type IntakeRecord,
  type NewIntake,
} from '../intake-repository.js';
import type { CatalogItem, CatalogKind } from '../../domain/catalog.js';
import type {
  ReferenceIdentity,
  ReferenceRecord,
} from '../../domain/reference.js';
import {
  CatalogRepository,
  type CatalogFilter,
} from '../catalog-repository.js';
import {
  ReferenceRepository,
  type NewReference,
  type ReferenceFilter,
} from '../reference-repository.js';

/** Repositorios en memoria para las pruebas: lo único que se simula es la base de datos. */

export class InMemoryCatalogs extends CatalogRepository {
  private nextId = 1;
  readonly rows: CatalogItem[] = [];

  list(kind: CatalogKind, filter: CatalogFilter) {
    return Promise.resolve(
      this.rows.filter(
        (i) =>
          i.kind === kind &&
          (filter.includeInactive || i.active) &&
          (!filter.q || i.key.includes(filter.q)),
      ),
    );
  }
  findById(kind: CatalogKind, id: string) {
    return Promise.resolve(
      this.rows.find((i) => i.kind === kind && i.id === id) ?? null,
    );
  }
  findByKey(kind: CatalogKind, key: string) {
    return Promise.resolve(
      this.rows.find((i) => i.kind === kind && i.key === key) ?? null,
    );
  }
  create(data: Omit<CatalogItem, 'id' | 'active'>) {
    const item = { ...data, id: `c${this.nextId++}`, active: true };
    this.rows.push(item);
    return Promise.resolve(item);
  }
  update(
    id: string,
    patch: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>>,
  ) {
    const item = this.rows.find((i) => i.id === id)!;
    Object.assign(item, patch);
    return Promise.resolve(item);
  }
}

export class InMemoryReferences extends ReferenceRepository {
  private nextId = 1;
  readonly rows: ReferenceRecord[] = [];
  list(f: ReferenceFilter) {
    return Promise.resolve(
      this.rows.filter(
        (r) =>
          (f.includeInactive || r.active) &&
          (!f.materialId || r.materialId === f.materialId) &&
          (!f.brandId || r.brandId === f.brandId) &&
          (!f.discTypeId || r.discTypeId === f.discTypeId) &&
          (!f.colorId || r.colorId === f.colorId),
      ),
    );
  }
  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }
  findByIdentity(i: ReferenceIdentity) {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.materialId === i.materialId &&
          r.brandId === i.brandId &&
          r.discTypeId === i.discTypeId &&
          r.colorId === i.colorId &&
          r.diameter === i.diameter &&
          r.height === i.height,
      ) ?? null,
    );
  }
  create(data: NewReference) {
    const row: ReferenceRecord = {
      ...data,
      id: `r${this.nextId++}`,
      active: true,
    };
    this.rows.push(row);
    return Promise.resolve(row);
  }
  update(
    id: string,
    patch: Partial<Pick<ReferenceRecord, 'minStock' | 'code' | 'active'>>,
  ) {
    const row = this.rows.find((r) => r.id === id)!;
    Object.assign(row, patch);
    return Promise.resolve(row);
  }
}

export class InMemoryIntakes extends IntakeRepository {
  private nextId = 1;
  readonly rows: IntakeRecord[] = [];
  /** Discos que el ingreso dejó creados (el repositorio real los guarda en su tabla). */
  readonly discs: {
    intakeId: string;
    referenceId: string;
    status: 'AVAILABLE';
  }[] = [];

  list() {
    return Promise.resolve([...this.rows]);
  }
  findById(id: string) {
    return Promise.resolve(this.copyOf(this.rows.find((r) => r.id === id)));
  }
  findByInvoice(supplierId: string, invoiceNumber: string) {
    return Promise.resolve(
      this.copyOf(
        this.rows.find(
          (r) =>
            r.supplierId === supplierId && r.invoiceNumber === invoiceNumber,
        ),
      ),
    );
  }
  /** Como la base de datos: cada lectura devuelve un objeto nuevo, no el que está guardado. */
  private copyOf(row?: IntakeRecord) {
    return row ? { ...row } : null;
  }
  setAttachment(id: string, attachment: AttachmentMeta | null) {
    const row = this.rows.find((r) => r.id === id)!;
    row.attachment = attachment;
    return Promise.resolve({ ...row });
  }
  create(data: NewIntake) {
    if (
      this.rows.some(
        (r) =>
          r.supplierId === data.supplierId &&
          r.invoiceNumber === data.invoiceNumber,
      )
    ) {
      return Promise.reject(
        new Conflict('Esa factura ya está registrada.', 'INVOICE_EXISTS'),
      );
    }
    const row: IntakeRecord = {
      ...data,
      id: `i${this.nextId++}`,
      attachment: null,
    };
    this.rows.push(row);
    for (const item of data.items) {
      for (let n = 0; n < item.quantity; n++) {
        this.discs.push({
          intakeId: row.id,
          referenceId: item.referenceId,
          status: 'AVAILABLE',
        });
      }
    }
    return Promise.resolve(row);
  }
}

export class InMemorySheets extends SpreadsheetReader {
  /** Hojas que «contiene» el archivo; si es null, el archivo se considera ilegible. */
  sheets: Grid[] | null = [];
  read() {
    return this.sheets
      ? Promise.resolve(this.sheets)
      : Promise.reject(new Error('corrupto'));
  }
}

export class InMemoryStock extends StockRepository {
  readonly counts = new Map<string, StockCount>();
  generalMinStock: number | null = null;
  getGeneralMinStock() {
    return Promise.resolve(this.generalMinStock);
  }
  setGeneralMinStock(minStock: number | null) {
    this.generalMinStock = minStock;
    return Promise.resolve();
  }
  countByReference() {
    return Promise.resolve(new Map(this.counts));
  }
}
