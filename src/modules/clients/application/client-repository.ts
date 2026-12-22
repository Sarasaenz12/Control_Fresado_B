import type { ClientData, ClientRecord } from '../domain/client.js';
import type { ClientsLookup } from './clients-lookup.js';
import type { ClientsRegistry } from './clients-registry.js';

export type ClientPatch = Partial<Omit<ClientRecord, 'id'>>;

/** Clientes guardados. Un correo repetido responde `Conflict` (`CLIENT_EMAIL_EXISTS`). */
export abstract class ClientRepository
  implements ClientsLookup, ClientsRegistry
{
  abstract list(): Promise<ClientRecord[]>;
  abstract findById(id: string): Promise<ClientRecord | null>;
  abstract create(data: ClientData): Promise<ClientRecord>;
  abstract update(id: string, patch: ClientPatch): Promise<ClientRecord>;
}
