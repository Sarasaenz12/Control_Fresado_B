import { randomUUID } from 'node:crypto';
import { ClientSessions } from '../client-sessions.js';

export class InMemoryClientSessions extends ClientSessions {
  private readonly rows = new Map<string, { owner: string; expiresAt: Date }>();

  open(owner: string, expiresAt: Date) {
    const id = randomUUID();
    this.rows.set(id, { owner, expiresAt });
    return Promise.resolve(id);
  }

  renew(id: string, owner: string, expiresAt: Date, now: Date) {
    const row = this.rows.get(id);
    const alive = row?.owner === owner && row.expiresAt > now;
    if (alive) this.rows.set(id, { owner, expiresAt });
    return Promise.resolve(alive);
  }

  revoke(id: string) {
    this.rows.delete(id);
    return Promise.resolve();
  }

  revokeAll(owner: string) {
    for (const [id, row] of this.rows)
      if (row.owner === owner) this.rows.delete(id);
    return Promise.resolve();
  }

  deleteExpired(now: Date) {
    for (const [id, row] of this.rows)
      if (row.expiresAt <= now) this.rows.delete(id);
    return Promise.resolve();
  }
}
