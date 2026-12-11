import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  ReferenceRepository,
  type NewReference,
  type ReferenceFilter,
} from '../application/reference-repository.js';
import type {
  ReferenceIdentity,
  ReferenceRecord,
} from '../domain/reference.js';

@Injectable()
export class PrismaReferenceRepository extends ReferenceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  list({ includeInactive, ...ids }: ReferenceFilter) {
    return this.prisma.discReference.findMany({
      where: { ...ids, ...(includeInactive ? {} : { active: true }) },
    });
  }

  findById(id: string) {
    return this.prisma.discReference.findUnique({ where: { id } });
  }

  findByIdentity(identity: ReferenceIdentity) {
    return this.prisma.discReference.findFirst({ where: identity });
  }

  create(data: NewReference) {
    return this.prisma.discReference.create({ data });
  }

  update(
    id: string,
    patch: Partial<Pick<ReferenceRecord, 'minStock' | 'code' | 'active'>>,
  ) {
    return this.prisma.discReference.update({ where: { id }, data: patch });
  }
}
