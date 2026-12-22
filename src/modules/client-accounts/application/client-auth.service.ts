import {
  DomainError,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import {
  CredentialCheck,
  normalizeEmail,
} from '../../../common/security/credential-check.js';
import type { LoginThrottle } from '../../../common/security/login-throttle.js';
import type { PasswordHasher } from '../../../common/security/password-hasher.js';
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
import type { ClientSessions } from './client-sessions.js';
import type { ClientTokenService } from './client-token-service.js';

/** Lo que escribe el cliente. El tipo no se pregunta: lo decide el ReTHUS. */
export type RegisterInput = Omit<ClientData, 'type' | 'email'> & {
  email: string;
  password: string;
};

export interface ClientSession {
  client: ClientProfile;
  accessToken: string;
  refreshToken: string;
}

const invalidSession = () =>
  new Unauthenticated('La sesión no es válida o venció.');

/** Cuenta de los clientes en el catálogo: registrarse, entrar, renovar y salir. */
export class ClientAuthService {
  private readonly credentials: CredentialCheck;

  constructor(
    private readonly accounts: ClientAccountRepository,
    private readonly sessions: ClientSessions,
    private readonly clients: ClientsRegistry,
    private readonly hasher: PasswordHasher,
    private readonly tokens: ClientTokenService,
    throttle: LoginThrottle,
    private readonly refreshTtlSeconds: number,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.credentials = new CredentialCheck(hasher, throttle);
  }

  /** Crea la cuenta y entra de una vez, sin aprobación previa (Sara, 22-dic-2026). */
  async register({ password, ...input }: RegisterInput) {
    const email = normalizeEmail(input.email);
    const profile = validClient({
      ...input,
      email,
      type: input.rethus ? 'DOCTOR' : 'DENTAL_TECHNICIAN',
    });
    const account = await this.accounts.create({
      email,
      passwordHash: await this.hasher.hash(password),
      policyAcceptedAt: this.now(),
      profile,
    });
    return this.openSession(await this.withRecord(account, profile));
  }

  async login(email: string, password: string): Promise<ClientSession> {
    const account = await this.credentials.verify(email, password, async (e) =>
      this.withActive(await this.accounts.findByEmail(e)),
    );
    return this.openSession(account);
  }

  async refresh(refreshToken: string | undefined): Promise<ClientSession> {
    if (!refreshToken) throw new Unauthenticated();
    const { accountId, sessionId } =
      await this.tokens.verifyRefresh(refreshToken);
    const account = await this.accounts.findById(accountId);
    const client = await this.profileOf(account);
    const renewed = await this.sessions.renew(
      sessionId,
      accountId,
      this.expiry(),
      this.now(),
    );
    if (!renewed) throw invalidSession();
    return this.issue(accountId, client, sessionId);
  }

  /** Cierra la sesión de ese dispositivo. Un token inválido no es un error: la meta ya se cumplió. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const claims = await this.tokens
      .verifyRefresh(refreshToken)
      .catch(() => null);
    if (claims) await this.sessions.revoke(claims.sessionId);
  }

  async me(accountId: string): Promise<ClientProfile> {
    return this.profileOf(await this.accounts.findById(accountId));
  }

  /**
   * Le crea su ficha. Si ya había una con ese correo (la agregó Camila), la cuenta queda sin unir hasta confirmar el
   * correo: sin confirmar, cualquiera podría ver los datos y pedidos de otro.
   */
  private async withRecord(account: ClientAccountRecord, profile: ClientData) {
    try {
      const { id } = await this.clients.create(profile);
      return await this.accounts.link(account.id, id);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'CLIENT_EMAIL_EXISTS')
        return account;
      throw error;
    }
  }

  /** Datos vigentes: los de la ficha, que Camila puede corregir; sin ficha, los que escribió. */
  private async dataOf(account: ClientAccountRecord) {
    if (!account.clientId)
      return account.profile && { ...account.profile, active: true };
    return this.clients.findById(account.clientId);
  }

  private async withActive(account: ClientAccountRecord | null) {
    if (!account) return null;
    const data = await this.dataOf(account);
    return { ...account, active: !!data?.active };
  }

  /** Lanza si la cuenta no existe o Camila apagó al cliente. */
  private async profileOf(
    account: ClientAccountRecord | null,
  ): Promise<ClientProfile> {
    const data = account && (await this.dataOf(account));
    if (!account || !data?.active) throw invalidSession();
    const { name, type, rethus, clinic, phone } = data;
    return {
      email: account.email,
      emailVerified: account.emailVerifiedAt !== null,
      name,
      type,
      rethus,
      clinic,
      phone,
    };
  }

  private expiry() {
    return new Date(this.now().getTime() + this.refreshTtlSeconds * 1000);
  }

  private async openSession(account: ClientAccountRecord) {
    const client = await this.profileOf(account);
    await this.sessions.deleteExpired(this.now()); // limpieza oportunista de sesiones vencidas
    const sessionId = await this.sessions.open(account.id, this.expiry());
    return this.issue(account.id, client, sessionId);
  }

  private async issue(
    accountId: string,
    client: ClientProfile,
    sessionId: string,
  ): Promise<ClientSession> {
    const [accessToken, refreshToken] = await Promise.all([
      this.tokens.issueAccess(accountId),
      this.tokens.issueRefresh(accountId, sessionId),
    ]);
    return { client, accessToken, refreshToken };
  }
}
