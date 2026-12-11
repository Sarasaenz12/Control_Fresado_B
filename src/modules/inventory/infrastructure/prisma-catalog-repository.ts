import { Injectable } from '@nestjs/common';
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

  create(data: Omit<CatalogItem, 'id' | 'active'>) {
    return this.prisma.catalogItem.create({ data });
  }

  update(
    id: string,
    patch: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>>,
  ) {
    return this.prisma.catalogItem.update({ where: { id }, data: patch });
  }
}
