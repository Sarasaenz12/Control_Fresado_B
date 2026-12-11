import {
  TooManyAttempts,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import { PasswordHasher } from '../../../common/security/password-hasher.js';
import {
  toPublicUser,
  UsersLookup,
  type PublicUser,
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

/** Casos de uso de sesión: iniciar y renovar. Cerrar sesión es solo borrar la cookie (ver el controlador). */
export class AuthService {
  /** Hash de relleno: comparar contra él cuando el correo no existe iguala el tiempo de respuesta. */
  private readonly decoyHash: Promise<string>;

  constructor(
    private readonly users: UsersLookup,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly throttle: LoginThrottle,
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

  /** Cambia un refresh token válido por una sesión nueva (rotación). El usuario debe seguir activo. */
  async refresh(refreshToken: string | undefined): Promise<AuthSession> {
    if (!refreshToken) throw new Unauthenticated();
    const { userId } = await this.tokens.verifyRefresh(refreshToken);
    const user = await this.users.findById(userId);
    if (!user?.active)
      throw new Unauthenticated('La sesión no es válida o venció.');
    return this.openSession(user);
  }

  private async openSession(user: UserRecord): Promise<AuthSession> {
    const [accessToken, refreshToken] = await Promise.all([
      this.tokens.issueAccess({ userId: user.id, role: user.role }),
      this.tokens.issueRefresh(user.id),
    ]);
    return { user: toPublicUser(user), accessToken, refreshToken };
  }
}
