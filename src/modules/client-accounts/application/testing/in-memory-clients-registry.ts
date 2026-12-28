import { randomUUID } from 'node:crypto';
import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  ClientsRegistry,
  type ClientData,
  type ClientRecord,
} from '../../../clients/index.js';

/** Fichas en memoria. `turnOff`, `turnOn` y `rename` imitan lo que hace Camila desde el aplicativo. */
export class InMemoryClientsRegistry extends ClientsRegistry {
  private readonly rows = new Map<string, ClientRecord>();

  list() {
    return Promise.resolve([...this.rows.values()]);
  }

  create(data: ClientData) {
    if ([...this.rows.values()].some((c) => c.email === data.email))
      return Promise.reject(new Conflict('Repetido', 'CLIENT_EMAIL_EXISTS'));
    const client = {
      ...data,
      id: randomUUID(),
      code: `CD${this.rows.size + 1}`,
      active: true,
    };
    this.rows.set(client.id, client);
    return Promise.resolve(client);
  }

  findByEmail(email: string) {
    const found = [...this.rows.values()].find((c) => c.email === email);
    return Promise.resolve(found ?? null);
  }

  update(id: string, data: Partial<ClientData>) {
    this.patch(id, data);
    return Promise.resolve(this.rows.get(id)!);
  }

  findById(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  turnOff(id: string) {
    this.patch(id, { active: false });
  }

  turnOn(id: string) {
    this.patch(id, { active: true });
  }

  rename(id: string, name: string) {
    this.patch(id, { name });
  }

  private patch(id: string, change: Partial<ClientRecord>) {
    this.rows.set(id, { ...this.rows.get(id)!, ...change });
  }
}
