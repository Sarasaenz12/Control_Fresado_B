import { randomUUID } from 'node:crypto';
import { Conflict } from '../../../../common/errors/domain-error.js';
import type { ClientData } from '../../domain/client.js';
import {
  ClientRepository,
  type ClientPatch,
  type ClientRecord,
} from '../client-repository.js';

/** Clientes en memoria para las pruebas, con la misma regla de correo único que la base. */
export class InMemoryClients extends ClientRepository {
  private readonly rows = new Map<string, ClientRecord>();

  list() {
    return Promise.resolve([...this.rows.values()]);
  }

  findById(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  create(data: ClientData) {
    return this.save({ id: randomUUID(), ...data, active: true });
  }

  update(id: string, patch: ClientPatch) {
    return this.save({ ...this.rows.get(id)!, ...patch });
  }

  private save(client: ClientRecord) {
    const repeated = [...this.rows.values()].some(
      (c) => c.id !== client.id && c.email && c.email === client.email,
    );
    if (repeated) {
      return Promise.reject(
        new Conflict('Correo repetido', 'CLIENT_EMAIL_EXISTS'),
      );
    }
    this.rows.set(client.id, client);
    return Promise.resolve(client);
  }
}
