import { TooManyAttempts, Unauthenticated } from '../errors/domain-error.js';
import type { LoginThrottle } from './login-throttle.js';
import type { PasswordHasher } from './password-hasher.js';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Mismo mensaje para correo inexistente, contraseña errónea y cuenta inactiva: no revela cuál falló. */
const invalidCredentials = () =>
  new Unauthenticated(
    'Correo o contraseña incorrectos.',
    'INVALID_CREDENTIALS',
  );

/**
 * Comprueba correo y contraseña con bloqueo tras varios fallos. La usan las dos entradas (trabajadores y clientes),
 * cada una con sus cuentas y su propio contador.
 */
export class CredentialCheck {
  /** Hash de relleno: comparar contra él cuando el correo no existe iguala el tiempo de respuesta. */
  private decoyHash?: Promise<string>;

  constructor(
    private readonly hasher: PasswordHasher,
    private readonly throttle: LoginThrottle,
  ) {}

  private decoy(): Promise<string> {
    this.decoyHash ??= this.hasher.hash('decoy-password-never-matches');
    return this.decoyHash;
  }

  /** Devuelve la cuenta o lanza `INVALID_CREDENTIALS` / `TOO_MANY_ATTEMPTS`. */
  async verify<T extends { passwordHash: string | null; active: boolean }>(
    email: string,
    password: string,
    find: (email: string) => Promise<T | null>,
  ): Promise<T> {
    const normalized = normalizeEmail(email);
    const lockedMs = this.throttle.lockedForMs(normalized);
    if (lockedMs > 0) throw new TooManyAttempts(Math.ceil(lockedMs / 1000));

    const account = await find(normalized);
    const matches = await this.hasher.verify(
      password,
      account?.passwordHash ?? (await this.decoy()),
    );
    if (!account?.passwordHash || !matches || !account.active) {
      this.throttle.recordFailure(normalized);
      throw invalidCredentials();
    }
    this.throttle.reset(normalized);
    return account;
  }
}
