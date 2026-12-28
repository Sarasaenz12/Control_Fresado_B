import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ClientSessions } from '../application/client-sessions.js';

@Injectable()
export class PrismaClientSessions extends ClientSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async open(accountId: string, expiresAt: Date) {
    const { id } = await this.prisma.clientSession.create({
      data: { accountId, expiresAt },
    });
    return id;
  }

  async renew(id: string, accountId: string, expiresAt: Date, now: Date) {
    const { count } = await this.prisma.clientSession.updateMany({
      where: { id, accountId, expiresAt: { gt: now } },
      data: { expiresAt },
    });
    return count === 1;
  }

  async revoke(id: string) {
    await this.prisma.clientSession.deleteMany({ where: { id } });
  }

  async revokeAll(accountId: string) {
    await this.prisma.clientSession.deleteMany({ where: { accountId } });
  }

  async deleteExpired(now: Date) {
    await this.prisma.clientSession.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }
}
