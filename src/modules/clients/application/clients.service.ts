import { Forbidden, NotFound } from '../../../common/errors/domain-error.js';
import type { ClientData, ClientRecord } from '../domain/client.js';
import { ClientRepository, type ClientPatch } from './client-repository.js';
import { validClient } from './valid-client.js';

export type ClientInput = ClientData;

/** Lista de clientes que administra Camila. Un cliente puede no tener cuenta en el portal. */
export class ClientsService {
  constructor(private readonly clients: ClientRepository) {}

  /** Todos, también los apagados, por nombre. La pantalla busca sobre esta lista mientras Camila escribe. */
  async list(): Promise<ClientRecord[]> {
    return (await this.clients.list()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
    );
  }

  async get(id: string): Promise<ClientRecord> {
    const client = await this.clients.findById(id);
    if (!client)
      throw new NotFound('El cliente no existe.', 'CLIENT_NOT_FOUND');
    return client;
  }

  // oxlint-disable-next-line require-await -- async para que un dato inválido llegue como promesa rechazada
  async create(input: ClientInput): Promise<ClientRecord> {
    return this.clients.create(validClient(input));
  }

  /**
   * Se valida la ficha como queda, no solo lo que llega: el tipo y el ReTHUS dependen uno del otro. `canReclassify`:
   * deciden qué precios ve el cliente, así que los cambia solo Camila (Sara, 28-dic-2026).
   */
  async update(
    id: string,
    patch: ClientPatch,
    { canReclassify }: { canReclassify: boolean },
  ): Promise<ClientRecord> {
    const current = await this.get(id);
    const next = { ...current, ...patch };
    const data = validClient(next);
    const reclassified =
      data.type !== current.type || data.rethus !== current.rethus;
    if (reclassified && !canReclassify)
      throw new Forbidden('Solo Camila cambia el tipo o el ReTHUS.');
    return this.clients.update(id, { ...data, active: next.active });
  }
}
