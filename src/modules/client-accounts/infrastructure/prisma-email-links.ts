import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { EmailLinks, type EmailLink } from '../application/email-links.js';
import type { EmailLinkPurpose } from '../domain/account-mails.js';

@Injectable()
export class PrismaEmailLinks extends EmailLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async replace({ accountId, purpose, ...link }: EmailLink) {
    await this.prisma.clientEmailLink.upsert({
      where: { accountId_purpose: { accountId, purpose } },
      create: { accountId, purpose, ...link },
      update: link,
    });
  }

  async lastSentAt(accountId: string, purpose: EmailLinkPurpose) {
    const row = await this.prisma.clientEmailLink.findUnique({
      where: { accountId_purpose: { accountId, purpose } },
      select: { createdAt: true },
    });
    return row?.createdAt ?? null;
  }

  async consume({
    now,
    ...query
  }: Parameters<EmailLinks['consume']>[0]): Promise<string | null> {
    const where = { ...query, expiresAt: { gt: now } };
    const row = await this.prisma.clientEmailLink.findFirst({
      where,
      select: { accountId: true },
    });
    if (!row) return null;
    // El borrado decide: si dos peticiones llegan a la vez, solo una lo gasta.
    const { count } = await this.prisma.clientEmailLink.deleteMany({ where });
    return count === 1 ? row.accountId : null;
  }
}
