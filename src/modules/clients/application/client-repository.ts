import type { ClientData, ClientRecord, ClientType } from '../domain/client.js';
import { matchClientByName } from '../domain/match-name.js';
import type { ClientsLookup } from './clients-lookup.js';
import type { ClientsRegistry } from './clients-registry.js';

export type ClientPatch = Partial<Omit<ClientRecord, 'id' | 'code'>>;

/** Clientes guardados. Un correo repetido responde `Conflict` (`CLIENT_EMAIL_EXISTS`). */
export abstract class ClientRepository
  implements ClientsLookup, ClientsRegistry
{
  abstract list(): Promise<ClientRecord[]>;
  abstract findById(id: string): Promise<ClientRecord | null>;
  abstract findByEmail(email: string): Promise<ClientRecord | null>;
  async findByName(name: string, type: ClientType | null) {
    return matchClientByName(await this.list(), name, type);
  }
  abstract create(data: ClientData): Promise<ClientRecord>;
  abstract update(id: string, patch: ClientPatch): Promise<ClientRecord>;
}
