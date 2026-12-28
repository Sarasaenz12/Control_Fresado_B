import type { EmailLinkPurpose } from '../../domain/account-mails.js';
import { EmailLinks, type EmailLink } from '../email-links.js';

export class InMemoryEmailLinks extends EmailLinks {
  private rows: EmailLink[] = [];

  replace(link: EmailLink) {
    this.rows = this.rows.filter(
      (r) => r.accountId !== link.accountId || r.purpose !== link.purpose,
    );
    this.rows.push(link);
    return Promise.resolve();
  }

  lastSentAt(accountId: string, purpose: EmailLinkPurpose) {
    const row = this.rows.find(
      (r) => r.accountId === accountId && r.purpose === purpose,
    );
    return Promise.resolve(row?.createdAt ?? null);
  }

  consume(query: Parameters<EmailLinks['consume']>[0]) {
    const row = this.rows.find(
      (r) =>
        r.tokenHash === query.tokenHash &&
        r.purpose === query.purpose &&
        r.expiresAt > query.now &&
        (!query.accountId || r.accountId === query.accountId),
    );
    this.rows = this.rows.filter((r) => r !== row);
    return Promise.resolve(row?.accountId ?? null);
  }
}
