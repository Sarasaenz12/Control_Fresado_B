import type {
  ReferenceIdentity,
  ReferenceRecord,
} from '../domain/reference.js';

export interface ReferenceFilter {
  materialId?: string;
  brandId?: string;
  discTypeId?: string;
  colorId?: string;
  includeInactive?: boolean;
}

export type NewReference = ReferenceIdentity &
  Pick<ReferenceRecord, 'minStock' | 'code'>;

/** Puerto de persistencia de referencias (Prisma en producción, memoria en las pruebas). */
export abstract class ReferenceRepository {
  abstract list(filter: ReferenceFilter): Promise<ReferenceRecord[]>;
  abstract findById(id: string): Promise<ReferenceRecord | null>;
  abstract findByIdentity(
    identity: ReferenceIdentity,
  ): Promise<ReferenceRecord | null>;
  abstract create(data: NewReference): Promise<ReferenceRecord>;
  abstract update(
    id: string,
    patch: Partial<Pick<ReferenceRecord, 'minStock' | 'code' | 'active'>>,
  ): Promise<ReferenceRecord>;
}
