import {
  BusinessRuleViolation,
  DomainError,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import {
  validClient,
  type ClientData,
  type ClientsRegistry,
} from '../../clients/index.js';
import type { ClientProfile } from '../domain/client-profile.js';
import type {
  ClientAccountRecord,
  ClientAccountRepository,
} from './client-account-repository.js';

/** Lo que el cliente puede cambiar. El tipo y el ReTHUS deciden sus precios: los corrige solo Camila. */
export type ProfileChange = Pick<ClientData, 'name' | 'address' | 'phone'>;

export const invalidSession = () =>
  new Unauthenticated('La sesión no es válida o venció.');

/** Los datos de quien tiene la cuenta: los de su ficha o, mientras no la tenga, los que escribió al registrarse. */
export class ClientProfiles {
  constructor(
    private readonly accounts: ClientAccountRepository,
    private readonly clients: ClientsRegistry,
  ) {}

  /** Lanza si la cuenta no existe o Camila apagó al cliente. */
  async of(account: ClientAccountRecord | null): Promise<ClientProfile> {
    const data = account && (await this.dataOf(account));
    if (!account || !data?.active) throw invalidSession();
    const { name, type, rethus, address, phone } = data;
    return {
      email: account.email,
      emailVerified: account.emailVerifiedAt !== null,
      name,
      type,
      rethus,
      address,
      phone,
    };
  }

  async isActive(account: ClientAccountRecord) {
    return !!(await this.dataOf(account))?.active;
  }

  async byId(accountId: string) {
    return this.of(await this.accounts.findById(accountId));
  }

  /** Quién pide. Sin el correo confirmado no se sabe si la ficha es suya, y sin eso no puede enviar pedidos. */
  async buyer(accountId: string) {
    const account = await this.accounts.findById(accountId);
    const { emailVerified, email, name, type } = await this.of(account);
    const clientId = account?.clientId;
    if (!emailVerified || !clientId) {
      throw new BusinessRuleViolation(
        'Confirma tu correo para poder enviar pedidos.',
        'EMAIL_NOT_CONFIRMED',
      );
    }
    return { clientId, email, name, type };
  }

  async update(accountId: string, change: ProfileChange) {
    const account = await this.accounts.findById(accountId);
    const { emailVerified: _, email, ...current } = await this.of(account);
    const next = validClient({ ...current, ...change, email });
    const { name, address, phone } = next;
    // El correo de la ficha lo lleva Camila: aquí solo cambian estos tres.
    if (account!.clientId)
      await this.clients.update(account!.clientId, { name, address, phone });
    else await this.accounts.saveProfile(accountId, next);
    return this.byId(accountId);
  }

  /**
   * Le crea su ficha. Si ya había una con ese correo (la agregó Camila), la cuenta queda sin unir hasta confirmar el
   * correo: sin confirmar, cualquiera podría ver los datos y pedidos de otro.
   */
  async createRecord(account: ClientAccountRecord) {
    if (account.clientId || !account.profile) return account;
    try {
      const { id } = await this.clients.create(account.profile);
      return await this.accounts.link(account.id, id);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'CLIENT_EMAIL_EXISTS')
        return account;
      throw error;
    }
  }

  /** Con el correo ya confirmado: la une a la ficha que tenía ese correo y completa solo lo que le faltaba. */
  async joinRecord(account: ClientAccountRecord) {
    const { profile } = account;
    if (account.clientId || !profile) return;
    const record = await this.clients.findByEmail(account.email);
    if (!record) {
      await this.createRecord(account);
      return;
    }
    await this.accounts.link(account.id, record.id);
    await this.clients.update(record.id, {
      address: record.address ?? profile.address,
      phone: record.phone ?? profile.phone,
      ...(record.type === 'DOCTOR' && {
        rethus: record.rethus ?? profile.rethus,
      }),
    });
  }

  private async dataOf(account: ClientAccountRecord) {
    if (!account.clientId)
      return account.profile && { ...account.profile, active: true };
    return this.clients.findById(account.clientId);
  }
}
