import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { diffFields, writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  CatalogRepository,
  type CatalogFilter,
} from '../application/catalog-repository.js';
import type { CatalogItem, CatalogKind } from '../domain/catalog.js';

@Injectable()
export class PrismaCatalogRepository extends CatalogRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  list(kind: CatalogKind, filter: CatalogFilter) {
    return this.prisma.catalogItem.findMany({
      where: {
        kind,
        ...(filter.includeInactive ? {} : { active: true }),
        ...(filter.q ? { key: { contains: filter.q } } : {}),
      },
    });
  }

  findById(kind: CatalogKind, id: string) {
    return this.prisma.catalogItem.findFirst({ where: { id, kind } });
  }

  findByKey(kind: CatalogKind, key: string) {
    return this.prisma.catalogItem.findUnique({
      where: { kind_key: { kind, key } },
    });
  }

  async create(data: Omit<CatalogItem, 'id' | 'active'>) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.catalogItem.create({ data });
        await writeAudit(tx, {
          action: 'CATALOG_ITEM_CREATED',
          entity: 'CatalogItem',
          entityId: created.id,
          after: { kind: created.kind, name: created.name },
        });
        return created;
      });
    } catch (error) {
      // Dos peticiones a la vez con el mismo nombre: la base rechaza la segunda.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ya existe un elemento con ese nombre.',
          'CATALOG_ITEM_EXISTS',
        );
      }
      throw error;
    }
  }

  update(
    id: string,
    patch: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.catalogItem.findUniqueOrThrow({ where: { id } });
      const updated = await tx.catalogItem.update({
        where: { id },
        data: patch,
      });
      await writeAudit(tx, {
        action: 'CATALOG_ITEM_UPDATED',
        entity: 'CatalogItem',
        entityId: id,
        ...diffFields(current, patch),
      });
      return updated;
    });
  }
}
