import { Injectable } from '@nestjs/common';
import { diffFields, writeAudit } from '../../audit/index.js';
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
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.discReference.create({ data });
      await writeAudit(tx, {
        action: 'REFERENCE_CREATED',
        entity: 'DiscReference',
        entityId: created.id,
        after: { ...data },
      });
      return created;
    });
  }

  update(
    id: string,
    patch: Partial<Pick<ReferenceRecord, 'minStock' | 'code' | 'active'>>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.discReference.findUniqueOrThrow({
        where: { id },
      });
      const updated = await tx.discReference.update({
        where: { id },
        data: patch,
      });
      await writeAudit(tx, {
        action: 'REFERENCE_UPDATED',
        entity: 'DiscReference',
        entityId: id,
        ...diffFields(current, patch),
      });
      return updated;
    });
  }
}
