import type { CatalogItem, CatalogKind } from '../domain/catalog.js';

export interface CatalogFilter {
  /** Texto ya normalizado (clave): sirve para sugerencias al escribir. */
  q?: string;
  includeInactive?: boolean;
}

/** Puerto de persistencia de los catálogos (lo implementa Prisma; las pruebas usan uno en memoria). */
export abstract class CatalogRepository {
  abstract list(
    kind: CatalogKind,
    filter: CatalogFilter,
  ): Promise<CatalogItem[]>;
  abstract findById(kind: CatalogKind, id: string): Promise<CatalogItem | null>;
  abstract findByKey(
    kind: CatalogKind,
    key: string,
  ): Promise<CatalogItem | null>;
  abstract create(
    data: Omit<CatalogItem, 'id' | 'active'>,
  ): Promise<CatalogItem>;
  abstract update(
    id: string,
    patch: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>>,
  ): Promise<CatalogItem>;
}
