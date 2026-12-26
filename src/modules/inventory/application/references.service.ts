import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { CatalogKind } from '../domain/catalog.js';
import type { ReferenceRecord } from '../domain/reference.js';
import { formatSize } from '../domain/size.js';
import { CatalogRepository } from './catalog-repository.js';
import {
  ReferenceRepository,
  type ReferenceFilter,
} from './reference-repository.js';

/** Lo único que sale por la API de una referencia. */
export interface ReferenceView {
  id: string;
  /** Medida corta: `98×18 A2`. */
  name: string;
  /** Tamaño en milímetros, para filtrar las existencias por tamaño (`?diameter=&height=`). */
  diameter: number;
  height: number;
  material: string;
  brand: string;
  discType: string;
  color: string;
  minStock: number | null;
  code: string | null;
  active: boolean;
}

export interface CreateReferenceInput {
  materialId: string;
  brandId: string;
  discTypeId: string;
  colorId: string;
  diameter: number;
  height: number;
  minStock?: number | null;
  code?: string | null;
}

export interface UpdateReferenceInput {
  minStock?: number | null;
  code?: string | null;
  active?: boolean;
}

type Names = Map<string, string>;

export class ReferencesService {
  constructor(
    private readonly references: ReferenceRepository,
    private readonly catalogs: CatalogRepository,
  ) {}

  async list(filter: ReferenceFilter): Promise<ReferenceView[]> {
    const [rows, names] = await Promise.all([
      this.references.list(filter),
      this.loadNames(),
    ]);
    return rows
      .map((row) => this.toView(row, names))
      .sort(
        (a, b) =>
          a.material.localeCompare(b.material) ||
          a.brand.localeCompare(b.brand) ||
          a.discType.localeCompare(b.discType) ||
          a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
  }

  async get(id: string): Promise<ReferenceView> {
    return this.toView(await this.require(id), await this.loadNames());
  }

  async create(input: CreateReferenceInput): Promise<ReferenceView> {
    await this.ensureActive('MATERIAL', input.materialId);
    await this.ensureActive('BRAND', input.brandId);
    await this.ensureActive('DISC_TYPE', input.discTypeId);
    await this.ensureActive('COLOR', input.colorId);

    const identity = {
      materialId: input.materialId,
      brandId: input.brandId,
      discTypeId: input.discTypeId,
      colorId: input.colorId,
      diameter: input.diameter,
      height: input.height,
    };
    if (await this.references.findByIdentity(identity)) {
      throw new Conflict('Esa referencia ya existe.', 'REFERENCE_EXISTS');
    }
    const created = await this.references.create({
      ...identity,
      minStock: input.minStock ?? null,
      code: input.code ?? null,
    });
    return this.toView(created, await this.loadNames());
  }

  /** La identidad (material, marca, tipo, medida, color) no se edita: cambiarla alteraría los discos que ya la usan. */
  async update(
    id: string,
    patch: UpdateReferenceInput,
  ): Promise<ReferenceView> {
    await this.require(id);
    const updated = await this.references.update(id, patch);
    return this.toView(updated, await this.loadNames());
  }

  private async require(id: string): Promise<ReferenceRecord> {
    const row = await this.references.findById(id);
    if (!row)
      throw new NotFound('La referencia no existe.', 'REFERENCE_NOT_FOUND');
    return row;
  }

  private async ensureActive(kind: CatalogKind, id: string) {
    const item = await this.catalogs.findById(kind, id);
    if (!item?.active) {
      throw new BusinessRuleViolation(
        'Uno de los valores elegidos no existe o está desactivado.',
        'CATALOG_ITEM_INVALID',
        { kind },
      );
    }
  }

  /** Nombres de todos los catálogos (incluidos los desactivados: una referencia vieja puede seguir usándolos). */
  private async loadNames(): Promise<Names> {
    const kinds: CatalogKind[] = ['MATERIAL', 'BRAND', 'DISC_TYPE', 'COLOR'];
    const lists = await Promise.all(
      kinds.map((k) => this.catalogs.list(k, { includeInactive: true })),
    );
    return new Map(lists.flat().map((i) => [i.id, i.name]));
  }

  private toView(row: ReferenceRecord, names: Names): ReferenceView {
    const name = (id: string) => names.get(id) ?? '';
    return {
      id: row.id,
      name: formatSize(row.diameter, row.height, name(row.colorId)),
      diameter: row.diameter,
      height: row.height,
      material: name(row.materialId),
      brand: name(row.brandId),
      discType: name(row.discTypeId),
      color: name(row.colorId),
      minStock: row.minStock,
      code: row.code,
      active: row.active,
    };
  }
}
