import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  findClientProblem,
  normalizeClient,
  type ClientData,
} from '../domain/client.js';
import {
  ClientRepository,
  type ClientPatch,
  type ClientRecord,
} from './client-repository.js';

export type ClientInput = ClientData;

function toValid(data: ClientData): ClientData {
  const client = normalizeClient(data);
  const problem = findClientProblem(client);
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
  return client;
}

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
    return this.clients.create(toValid(input));
  }

  /** Se valida la ficha como queda, no solo lo que llega: el tipo y el ReTHUS dependen uno del otro. */
  async update(id: string, patch: ClientPatch): Promise<ClientRecord> {
    const next = { ...(await this.get(id)), ...patch };
    return this.clients.update(id, { ...toValid(next), active: next.active });
  }
}
