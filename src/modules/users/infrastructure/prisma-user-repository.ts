import { Injectable } from '@nestjs/common';
import { diffFields, writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  UserRepository,
  type NewUser,
} from '../application/user-repository.js';
import { revokesSessions } from '../domain/revokes-sessions.js';
import type { UserRecord } from '../domain/user.js';

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  list() {
    return this.prisma.user.findMany();
  }

  create(data: NewUser) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data });
      await writeAudit(tx, {
        action: 'USER_CREATED',
        entity: 'User',
        entityId: created.id,
        // Nunca la contraseña ni su hash.
        after: {
          email: created.email,
          name: created.name,
          role: created.role,
          active: created.active,
        },
      });
      return created;
    });
  }

  update(id: string, patch: Partial<Omit<UserRecord, 'id'>>) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id } });
      const updated = await tx.user.update({ where: { id }, data: patch });
      // Misma transacción: el cambio y el cierre de sesiones ocurren juntos o no ocurren.
      if (revokesSessions(current, patch)) {
        await tx.refreshSession.deleteMany({ where: { userId: id } });
      }
      const { passwordHash, ...visible } = patch;
      const { before, after } = diffFields(current, visible);
      await writeAudit(tx, {
        action: 'USER_UPDATED',
        entity: 'User',
        entityId: id,
        before,
        // De la contraseña solo queda que cambió, nunca el hash.
        after:
          passwordHash === undefined
            ? after
            : { ...after, passwordChanged: true },
      });
      return updated;
    });
  }

  countActiveAdmins(exceptId: string) {
    return this.prisma.user.count({
      where: { role: 'ADMIN', active: true, id: { not: exceptId } },
    });
  }
}
