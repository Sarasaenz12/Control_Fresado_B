import { Injectable } from '@nestjs/common';
import { Prisma, type ClientAccount } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { ClientData } from '../../clients/index.js';
import {
  ClientAccountRepository,
  type ClientAccountRecord,
  type NewClientAccount,
} from '../application/client-account-repository.js';

const toRecord = (row: ClientAccount): ClientAccountRecord => ({
  id: row.id,
  email: row.email,
  emailVerifiedAt: row.emailVerifiedAt,
  passwordHash: row.passwordHash,
  policyAcceptedAt: row.policyAcceptedAt,
  clientId: row.clientId,
  // Solo lo escribe `create`, con datos ya validados.
  profile: row.profile as ClientData | null,
});

const isRepeated = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class PrismaClientAccountRepository extends ClientAccountRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create({ profile, ...account }: NewClientAccount) {
    try {
      return toRecord(
        await this.prisma.clientAccount.create({
          data: { ...account, profile: { ...profile } },
        }),
      );
    } catch (error) {
      if (isRepeated(error)) {
        throw new Conflict(
          'Ya hay una cuenta con ese correo. Entra con tu contraseña.',
          'ACCOUNT_EXISTS',
        );
      }
      throw error;
    }
  }

  async link(id: string, clientId: string) {
    try {
      return toRecord(
        await this.prisma.clientAccount.update({
          where: { id },
          data: { clientId, profile: Prisma.DbNull },
        }),
      );
    } catch (error) {
      if (isRepeated(error)) {
        throw new Conflict(
          'Ese correo ya está unido a otra cuenta. Escríbenos y lo arreglamos.',
          'CLIENT_ALREADY_LINKED',
        );
      }
      throw error;
    }
  }

  async saveProfile(id: string, profile: ClientData) {
    await this.prisma.clientAccount.update({
      where: { id },
      data: { profile: { ...profile } },
    });
  }

  async markVerified(id: string, emailVerifiedAt: Date) {
    await this.prisma.clientAccount.update({
      where: { id },
      data: { emailVerifiedAt },
    });
  }

  async setPassword(id: string, passwordHash: string) {
    await this.prisma.clientAccount.update({
      where: { id },
      data: { passwordHash },
    });
  }

  async findByEmail(email: string) {
    const row = await this.prisma.clientAccount.findUnique({
      where: { email },
    });
    return row && toRecord(row);
  }

  async findById(id: string) {
    const row = await this.prisma.clientAccount.findUnique({ where: { id } });
    return row && toRecord(row);
  }
}
