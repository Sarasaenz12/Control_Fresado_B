import type { ClientData, ClientRecord } from '../domain/client.js';

/** API pública para el módulo que da cuenta a los clientes. Los datos se pasan antes por `validClient`. */
export abstract class ClientsRegistry {
  /** Un correo que ya tiene otra ficha responde `Conflict` (`CLIENT_EMAIL_EXISTS`). */
  abstract create(data: ClientData): Promise<ClientRecord>;
  abstract findById(id: string): Promise<ClientRecord | null>;
}
