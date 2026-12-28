import { randomUUID } from 'node:crypto';
import { Conflict } from '../../../../common/errors/domain-error.js';
import type { ClientData } from '../../../clients/index.js';
import {
  ClientAccountRepository,
  type ClientAccountRecord,
  type NewClientAccount,
} from '../client-account-repository.js';

/** Cuentas en memoria para las pruebas, con la misma regla de correo único que la base. */
export class InMemoryClientAccounts extends ClientAccountRepository {
  private readonly rows = new Map<string, ClientAccountRecord>();

  all() {
    return [...this.rows.values()];
  }

  create(data: NewClientAccount) {
    if (this.all().some((a) => a.email === data.email))
      return Promise.reject(new Conflict('Repetida', 'ACCOUNT_EXISTS'));
    return this.save({
      ...data,
      id: randomUUID(),
      emailVerifiedAt: null,
      clientId: null,
    });
  }

  link(id: string, clientId: string) {
    return this.save({ ...this.rows.get(id)!, clientId, profile: null });
  }

  async saveProfile(id: string, profile: ClientData) {
    await this.save({ ...this.rows.get(id)!, profile });
  }

  async markVerified(id: string, emailVerifiedAt: Date) {
    await this.save({ ...this.rows.get(id)!, emailVerifiedAt });
  }

  async setPassword(id: string, passwordHash: string) {
    await this.save({ ...this.rows.get(id)!, passwordHash });
  }

  findByEmail(email: string) {
    return Promise.resolve(this.all().find((a) => a.email === email) ?? null);
  }

  findById(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  private save(account: ClientAccountRecord) {
    this.rows.set(account.id, account);
    return Promise.resolve(account);
  }
}
