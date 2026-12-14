import {
  TooManyAttempts,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import { PasswordHasher } from '../../../common/security/password-hasher.js';
import {
  toPublicUser,
  UsersLookup,
  type PublicUser,
  UserSessions,
  type UserRecord,
} from '../../users/index.js';
import { LoginThrottle } from '../domain/login-throttle.js';
import { TokenService } from './token-service.js';

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

/** Mismo mensaje para correo inexistente, contraseña errónea y usuario inactivo: no revela cuál falló. */
const invalidCredentials = () =>
  new Unauthenticated(
    'Correo o contraseña incorrectos.',
    'INVALID_CREDENTIALS',
  );

/** Casos de uso de sesión: iniciar, renovar y cerrar. El token de refresco solo vale mientras exista su sesión. */
export class AuthService {
  /** Hash de relleno: comparar contra él cuando el correo no existe iguala el tiempo de respuesta. */
  private readonly decoyHash: Promise<string>;

  constructor(
    private readonly users: UsersLookup,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly throttle: LoginThrottle,
    private readonly sessions: UserSessions,
    private readonly refreshTtlSeconds: number,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.decoyHash = hasher.hash('decoy-password-never-matches');
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const normalized = email.trim().toLowerCase();

    const lockedMs = this.throttle.lockedForMs(normalized);
    if (lockedMs > 0) throw new TooManyAttempts(Math.ceil(lockedMs / 1000));

    const user = await this.users.findByEmail(normalized);
    const passwordMatches = await this.hasher.verify(
      password,
      user?.passwordHash ?? (await this.decoyHash),
    );
    if (!user || !passwordMatches || !user.active) {
      this.throttle.recordFailure(normalized);
      throw invalidCredentials();
    }

    this.throttle.reset(normalized);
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
