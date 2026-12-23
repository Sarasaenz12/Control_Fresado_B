import type { ClientType } from '../domain/client.js';

/** Lo que otros módulos necesitan saber de un cliente. */
export interface ClientSummary {
  id: string;
  name: string;
  /** Decide su lista de precios. */
  type: ClientType;
  active: boolean;
}

/** API pública de lectura de clientes para otros módulos (órdenes). Quien la usa no toca la tabla. */
export abstract class ClientsLookup {
  abstract findById(id: string): Promise<ClientSummary | null>;
  /** El único cliente activo con ese nombre (y de ese tipo, si se sabe); null si no hay o hay varios. */
  abstract findByName(
    name: string,
    type: ClientType | null,
  ): Promise<ClientSummary | null>;
}
