import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { UserSessions } from '../application/user-sessions.js';

@Injectable()
export class PrismaUserSessions extends UserSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async open(userId: string, expiresAt: Date) {
    const session = await this.prisma.refreshSession.create({
      data: { userId, expiresAt },
    });
    return session.id;
  }

  async renew(sessionId: string, userId: string, expiresAt: Date, now: Date) {
    const { count } = await this.prisma.refreshSession.updateMany({
      where: { id: sessionId, userId, expiresAt: { gt: now } },
      data: { expiresAt },
    });
    return count === 1;
  }

  async revoke(sessionId: string) {
    await this.prisma.refreshSession.deleteMany({ where: { id: sessionId } });
  }

  async deleteExpired(now: Date) {
    await this.prisma.refreshSession.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }
}
