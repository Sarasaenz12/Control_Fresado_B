import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { diffFields, writeAudit } from '../../audit/index.js';
import {
  ClientRepository,
  type ClientPatch,
} from '../application/client-repository.js';
import { nextClientCode, type ClientData } from '../domain/client.js';

const select = {
  id: true,
  code: true,
  name: true,
  type: true,
  rethus: true,
  address: true,
  phone: true,
  email: true,
  active: true,
} satisfies Prisma.ClientSelect;

@Injectable()
export class PrismaClientRepository extends ClientRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  list() {
    return this.prisma.client.findMany({ select });
  }

  findById(id: string) {
    return this.prisma.client.findUnique({ where: { id }, select });
  }

  findByEmail(email: string) {
    return this.prisma.client.findUnique({ where: { email }, select });
  }

  create(data: ClientData) {
    return this.write(async (tx) => {
      // Una alta a la vez: dos clientes nuevos al tiempo no reciben el mismo código.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('client-code'))`;
      const used = await tx.client.findMany({ select: { code: true } });
      const code = nextClientCode(
        data.type,
        used.map((c) => c.code),
      );
      const client = await tx.client.create({
        data: { ...data, code },
        select,
      });
      await writeAudit(tx, {
        action: 'CLIENT_CREATED',
        entity: 'Client',
        entityId: client.id,
        after: { code, ...data },
      });
      return client;
    });
  }

  update(id: string, patch: ClientPatch) {
    return this.write(async (tx) => {
      const current = await tx.client.findUniqueOrThrow({
        where: { id },
        select,
      });
      const changes = diffFields(current, patch);
      if (Object.keys(changes.after).length === 0) return current;
      await writeAudit(tx, {
        action: 'CLIENT_UPDATED',
        entity: 'Client',
        entityId: id,
        ...changes,
      });
      return tx.client.update({ where: { id }, data: patch, select });
    });
  }

  /** Ejecuta el cambio en una transacción y traduce el correo repetido. */
  private async write<T>(
    change: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(change);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ya hay un cliente con ese correo.',
          'CLIENT_EMAIL_EXISTS',
        );
      }
      throw error;
    }
  }
}
