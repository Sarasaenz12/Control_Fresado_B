import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  normalizeCatalogName,
  type CatalogItem,
  type CatalogKind,
} from '../domain/catalog.js';
import { CatalogRepository } from './catalog-repository.js';

/** Lo único que sale por la API de un elemento de catálogo. */
export interface CatalogItemView {
  id: string;
  name: string;
  active: boolean;
}

const toView = ({ id, name, active }: CatalogItem): CatalogItemView => ({
  id,
  name,
  active,
});

export class CatalogsService {
  constructor(private readonly repo: CatalogRepository) {}

  async list(
    kind: CatalogKind,
    filter: { q?: string; includeInactive?: boolean },
  ): Promise<CatalogItemView[]> {
    const q = filter.q ? normalizeCatalogName(kind, filter.q).key : undefined;
    const items = await this.repo.list(kind, {
      q,
      includeInactive: filter.includeInactive,
    });
    return items.sort((a, b) => a.name.localeCompare(b.name)).map(toView);
  }

  async create(kind: CatalogKind, rawName: string): Promise<CatalogItemView> {
    const { name, key } = normalizeCatalogName(kind, rawName);
    await this.ensureFree(kind, key);
    return toView(await this.repo.create({ kind, name, key }));
  }

  /**
   * Devuelve el elemento con ese nombre o lo crea si es nuevo (así un ingreso con un proveedor nuevo lo agrega al catálogo
   * sin duplicarlo). Si existe pero está desactivado no se reutiliza en silencio: hay que reactivarlo antes.
   */
  async findOrCreate(
    kind: CatalogKind,
    rawName: string,
  ): Promise<CatalogItemView> {
    const { name, key } = normalizeCatalogName(kind, rawName);
    const existing = await this.repo.findByKey(kind, key);
    if (!existing) return toView(await this.createOrReuse(kind, name, key));
    if (!existing.active) {
      throw new BusinessRuleViolation(
        'Ese elemento está desactivado; reactívalo para usarlo.',
        'CATALOG_ITEM_INACTIVE',
      );
    }
    return toView(existing);
  }

  /** Si otra petición creó el mismo elemento justo antes, la base lo rechaza: se usa el que ya existe. */
  private async createOrReuse(kind: CatalogKind, name: string, key: string) {
    try {
      return await this.repo.create({ kind, name, key });
    } catch (error) {
      const winner =
        error instanceof Conflict ? await this.repo.findByKey(kind, key) : null;
      if (!winner) throw error;
      return winner;
    }
  }

  async update(
    kind: CatalogKind,
    id: string,
    patch: { name?: string; active?: boolean },
  ): Promise<CatalogItemView> {
    const current = await this.repo.findById(kind, id);
    if (!current)
      throw new NotFound('El elemento no existe.', 'CATALOG_ITEM_NOT_FOUND');

    const changes: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>> = {};
    if (patch.name !== undefined) {
      const { name, key } = normalizeCatalogName(kind, patch.name);
      if (key !== current.key) await this.ensureFree(kind, key); // cambiar solo mayúsculas sobre sí mismo es válido
      Object.assign(changes, { name, key });
    }
    if (patch.active !== undefined) changes.active = patch.active;
    return toView(await this.repo.update(id, changes));
  }

  private async ensureFree(kind: CatalogKind, key: string) {
    if (await this.repo.findByKey(kind, key)) {
      throw new Conflict(
        'Ya existe un elemento con ese nombre.',
        'CATALOG_ITEM_EXISTS',
      );
    }
  }
}
