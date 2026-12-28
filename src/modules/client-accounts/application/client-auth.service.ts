import {
  BusinessRuleViolation,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import {
  CredentialCheck,
  normalizeEmail,
} from '../../../common/security/credential-check.js';
import type { LoginThrottle } from '../../../common/security/login-throttle.js';
import type { PasswordHasher } from '../../../common/security/password-hasher.js';
import { validClient, type ClientData } from '../../clients/index.js';
import type { ClientProfile } from '../domain/client-profile.js';
import type {
  ClientAccountRecord,
  ClientAccountRepository,
} from './client-account-repository.js';
import { invalidSession, type ClientProfiles } from './client-profiles.js';
import type { ClientSessions } from './client-sessions.js';
import type { ClientTokenService } from './client-token-service.js';

/** Lo que escribe el cliente. */
export type RegisterInput = ClientData & {
  email: string;
  password: string;
};

export interface ClientSession {
  client: ClientProfile;
  accessToken: string;
  refreshToken: string;
}

/** Cuenta de los clientes en el catálogo: registrarse, entrar, renovar y salir. */
export class ClientAuthService {
  private readonly credentials: CredentialCheck;

  constructor(
    private readonly accounts: ClientAccountRepository,
    private readonly sessions: ClientSessions,
    private readonly profiles: ClientProfiles,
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
    const profile = validClient({ ...input, email });
    if (profile.type === 'DOCTOR' && !profile.rethus)
      throw new BusinessRuleViolation(
        'Escribe tu número de ReTHUS.',
        'CLIENT_RETHUS_REQUIRED',
      );
    const account = await this.accounts.create({
      email,
      passwordHash: await this.hasher.hash(password),
      policyAcceptedAt: this.now(),
      profile,
    });
    const session = await this.openSession(
      await this.profiles.createRecord(account),
    );
    return { ...session, accountId: account.id };
  }

  async login(email: string, password: string): Promise<ClientSession> {
    const account = await this.credentials.verify(email, password, (e) =>
      this.withActive(e),
    );
    return this.openSession(account);
  }

  async refresh(refreshToken: string | undefined): Promise<ClientSession> {
    if (!refreshToken) throw new Unauthenticated();
    const { accountId, sessionId } =
      await this.tokens.verifyRefresh(refreshToken);
    const client = await this.profiles.byId(accountId);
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

  private async withActive(email: string) {
    const account = await this.accounts.findByEmail(email);
    return (
      account && {
        ...account,
        active: await this.profiles.isActive(account),
      }
    );
  }

  private expiry() {
    return new Date(this.now().getTime() + this.refreshTtlSeconds * 1000);
  }

  private async openSession(account: ClientAccountRecord) {
    const client = await this.profiles.of(account);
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
