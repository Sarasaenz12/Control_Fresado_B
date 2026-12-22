import type { ClientData } from '../domain/client.js';
import type { ClientsLookup } from './clients-lookup.js';

export interface ClientRecord extends ClientData {
  id: string;
  /** Apagado: no se puede elegir en órdenes nuevas; las que ya tiene se conservan. */
  active: boolean;
}

export type ClientPatch = Partial<Omit<ClientRecord, 'id'>>;

/** Clientes guardados. Un correo repetido responde `Conflict` (`CLIENT_EMAIL_EXISTS`). */
export abstract class ClientRepository implements ClientsLookup {
  abstract list(): Promise<ClientRecord[]>;
  abstract findById(id: string): Promise<ClientRecord | null>;
  abstract create(data: ClientData): Promise<ClientRecord>;
  abstract update(id: string, patch: ClientPatch): Promise<ClientRecord>;
}
