import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { CredentialCheck } from '../../../common/security/credential-check.js';
import { LoginThrottle } from '../../../common/security/login-throttle.js';
import { PasswordHasher } from '../../../common/security/password-hasher.js';
import {
  toPublicUser,
  UsersLookup,
  type PublicUser,
  UserSessions,
  type UserRecord,
} from '../../users/index.js';
import { TokenService } from './token-service.js';

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

/** Casos de uso de sesión: iniciar, renovar y cerrar. El token de refresco solo vale mientras exista su sesión. */
export class AuthService {
  private readonly credentials: CredentialCheck;

  constructor(
    private readonly users: UsersLookup,
    hasher: PasswordHasher,
    private readonly tokens: TokenService,
    throttle: LoginThrottle,
    private readonly sessions: UserSessions,
    private readonly refreshTtlSeconds: number,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.credentials = new CredentialCheck(hasher, throttle);
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const user = await this.credentials.verify(email, password, (e) =>
      this.users.findByEmail(e),
    );
    return this.openSession(user);
  }

  /** Cambia un refresh token válido por una sesión nueva. La sesión debe existir y la persona seguir activa. */
  async refresh(refreshToken: string | undefined): Promise<AuthSession> {
    if (!refreshToken) throw new Unauthenticated();
    const { userId, sessionId } = await this.tokens.verifyRefresh(refreshToken);
    const user = await this.users.findById(userId);
    if (!user?.active) throw this.invalidSession();
    // Renueva la misma sesión (vigencia deslizante); si fue revocada o venció, no hay renovación.
    const renewed = await this.sessions.renew(
      sessionId,
      userId,
      this.expiry(),
      this.now(),
    );
    if (!renewed) throw this.invalidSession();
    return this.issue(user, sessionId);
  }

  /** Cierra la sesión del token de refresco recibido. Un token inválido o ya revocado no es un error: la meta ya se cumplió. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const claims = await this.tokens
      .verifyRefresh(refreshToken)
      .catch(() => null);
    if (claims) await this.sessions.revoke(claims.sessionId);
  }

  private invalidSession() {
    return new Unauthenticated('La sesión no es válida o venció.');
  }

  private expiry() {
    return new Date(this.now().getTime() + this.refreshTtlSeconds * 1000);
  }

  private async openSession(user: UserRecord): Promise<AuthSession> {
    await this.sessions.deleteExpired(this.now()); // limpieza oportunista de sesiones vencidas
    const sessionId = await this.sessions.open(user.id, this.expiry());
    return this.issue(user, sessionId);
  }

  private async issue(
    user: UserRecord,
    sessionId: string,
  ): Promise<AuthSession> {
    const [accessToken, refreshToken] = await Promise.all([
      this.tokens.issueAccess({ userId: user.id, role: user.role }),
      this.tokens.issueRefresh(user.id, sessionId),
    ]);
    return { user: toPublicUser(user), accessToken, refreshToken };
  }
}
