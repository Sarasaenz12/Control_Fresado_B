import {
  Unauthenticated,
  TooManyAttempts,
} from '../../../common/errors/domain-error.js';
import { BcryptPasswordHasher } from '../../../common/security/password-hasher.js';
import {
  UsersLookup,
  UserSessions,
  type UserRecord,
} from '../../users/index.js';
import { LoginThrottle } from '../../../common/security/login-throttle.js';
import { JoseTokenService } from '../infrastructure/jose-token.service.js';
import { AuthService } from './auth.service.js';

/** Repositorio en memoria: lo único que se simula es la base de datos. */
class InMemoryUsers extends UsersLookup {
  constructor(private readonly users: UserRecord[]) {
    super();
  }
  findByEmail(email: string) {
    const wanted = email.trim().toLowerCase();
    return Promise.resolve(this.users.find((u) => u.email === wanted) ?? null);
  }
  findById(id: string) {
    return Promise.resolve(this.users.find((u) => u.id === id) ?? null);
  }
}

/** Sesiones en memoria; `revokeAllOf` imita lo que hace el repositorio al cambiar clave, rol o baja. */
class InMemorySessions extends UserSessions {
  readonly rows = new Map<string, { userId: string; expiresAt: Date }>();
  private seq = 0;
  open(userId: string, expiresAt: Date) {
    const id = `s${++this.seq}`;
    this.rows.set(id, { userId, expiresAt });
    return Promise.resolve(id);
  }
  renew(sessionId: string, userId: string, expiresAt: Date, now: Date) {
    const row = this.rows.get(sessionId);
    if (!row || row.userId !== userId || row.expiresAt <= now)
      return Promise.resolve(false);
    row.expiresAt = expiresAt;
    return Promise.resolve(true);
  }
  revoke(sessionId: string) {
    this.rows.delete(sessionId);
    return Promise.resolve();
  }
  deleteExpired(now: Date) {
    for (const [id, row] of this.rows)
      if (row.expiresAt <= now) this.rows.delete(id);
    return Promise.resolve();
  }
  revokeAllOf(userId: string) {
    for (const [id, row] of this.rows)
      if (row.userId === userId) this.rows.delete(id);
  }
}

const hasher = new BcryptPasswordHasher(4);
const tokens = new JoseTokenService({
  accessSecret: 'a'.repeat(32),
  refreshSecret: 'r'.repeat(32),
  accessTtlSeconds: 900,
  refreshTtlSeconds: 604_800,
});

async function setup() {
  const camila: UserRecord = {
    id: 'u-camila',
    email: 'camila@vantia.lab',
    name: 'Camila',
    role: 'ADMIN',
    passwordHash: await hasher.hash('s3cret-pass'),
    active: true,
  };
  const retired: UserRecord = {
    ...camila,
    id: 'u-retired',
    email: 'retired@vantia.lab',
    active: false,
  };
  let now = 0;
  const sessions = new InMemorySessions();
  const service = new AuthService(
    new InMemoryUsers([camila, retired]),
    hasher,
    tokens,
    new LoginThrottle({ maxFailures: 3, lockMs: 60_000, now: () => now }),
    sessions,
    604_800,
    () => new Date(1_800_000_000_000 + now),
  );
  return { service, sessions, advance: (ms: number) => (now += ms) };
}

describe('AuthService.login', () => {
  it('opens a session with valid credentials and never exposes the hash', async () => {
    const { service } = await setup();
    const session = await service.login('camila@vantia.lab', 's3cret-pass');
    expect(session.user).toEqual({
      id: 'u-camila',
      email: 'camila@vantia.lab',
      name: 'Camila',
      role: 'ADMIN',
    });
    await expect(tokens.verifyAccess(session.accessToken)).resolves.toEqual({
      userId: 'u-camila',
      role: 'ADMIN',
    });
    await expect(tokens.verifyRefresh(session.refreshToken)).resolves.toEqual({
      userId: 'u-camila',
      sessionId: 's1',
    });
  });

  it('ignores letter case and spaces around the email', async () => {
    const { service } = await setup();
    await expect(
      service.login('  CAMILA@Vantia.lab ', 's3cret-pass'),
    ).resolves.toBeDefined();
  });

  it.each([
    ['wrong password', 'camila@vantia.lab', 'nope'],
    ['unknown email', 'ghost@vantia.lab', 's3cret-pass'],
    [
      'inactive user, even with the right password',
      'retired@vantia.lab',
      's3cret-pass',
    ],
  ])(
    'rejects %s with the same generic error',
    async (_case, email, password) => {
      const { service } = await setup();
      const error = await service
        .login(email, password)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Unauthenticated);
      expect(error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    },
  );

  it('locks the email after repeated failures, even for the right password', async () => {
    const { service } = await setup();
    for (let i = 0; i < 3; i++) {
      await service.login('camila@vantia.lab', 'bad').catch(() => undefined);
    }
    const error = await service
      .login('camila@vantia.lab', 's3cret-pass')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TooManyAttempts);
    expect(error).toMatchObject({ details: { retryAfterSeconds: 60 } });
  });

  it('lets the user back in once the lock expires', async () => {
    const { service, advance } = await setup();
    for (let i = 0; i < 3; i++) {
      await service.login('camila@vantia.lab', 'bad').catch(() => undefined);
    }
    advance(60_000);
    await expect(
      service.login('camila@vantia.lab', 's3cret-pass'),
    ).resolves.toBeDefined();
  });

  it('a successful login clears earlier failures', async () => {
    const { service } = await setup();
    await service.login('camila@vantia.lab', 'bad').catch(() => undefined);
    await service.login('camila@vantia.lab', 'bad').catch(() => undefined);
    await service.login('camila@vantia.lab', 's3cret-pass');
    await service.login('camila@vantia.lab', 'bad').catch(() => undefined);
    await expect(
      service.login('camila@vantia.lab', 's3cret-pass'),
    ).resolves.toBeDefined();
  });
});

describe('AuthService.refresh', () => {
  it('issues a new session from a valid refresh token', async () => {
    const { service } = await setup();
    const first = await service.login('camila@vantia.lab', 's3cret-pass');
    const next = await service.refresh(first.refreshToken);
    expect(next.user.id).toBe('u-camila');
    await expect(tokens.verifyAccess(next.accessToken)).resolves.toMatchObject({
      userId: 'u-camila',
    });
  });

  it('rejects an access token, garbage and a missing token', async () => {
    const { service } = await setup();
    const { accessToken } = await service.login(
      'camila@vantia.lab',
      's3cret-pass',
    );
    for (const bad of [accessToken, 'garbage', undefined]) {
      await expect(service.refresh(bad)).rejects.toBeInstanceOf(
        Unauthenticated,
      );
    }
  });

  it('rejects the refresh token of a user deactivated after logging in', async () => {
    const { service } = await setup();
    const token = await tokens.issueRefresh('u-retired', 's-any');
    await expect(service.refresh(token)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('keeps the same session and extends it on each refresh', async () => {
    const { service, sessions, advance } = await setup();
    const first = await service.login('camila@vantia.lab', 's3cret-pass');
    const before = sessions.rows.get('s1')!.expiresAt.getTime();
    advance(60_000);
    await service.refresh(first.refreshToken);
    expect(sessions.rows.size).toBe(1);
    expect(sessions.rows.get('s1')!.expiresAt.getTime()).toBe(before + 60_000);
  });

  it('rejects a refresh token whose session was revoked', async () => {
    const { service, sessions } = await setup();
    const { refreshToken } = await service.login(
      'camila@vantia.lab',
      's3cret-pass',
    );
    sessions.revokeAllOf('u-camila'); // lo que pasa al cambiar la clave, el rol o dar de baja
    await expect(service.refresh(refreshToken)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('rejects a refresh token whose session expired', async () => {
    const { service, advance } = await setup();
    const { refreshToken } = await service.login(
      'camila@vantia.lab',
      's3cret-pass',
    );
    advance(604_800_000);
    await expect(service.refresh(refreshToken)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('rejects an old-style refresh token with no session id', async () => {
    const { service } = await setup();
    const { SignJWT } = await import('jose');
    const old = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u-camila')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('r'.repeat(32)));
    await expect(service.refresh(old)).rejects.toBeInstanceOf(Unauthenticated);
  });
});

describe('AuthService.logout', () => {
  it('revokes only that session and the token stops working', async () => {
    const { service, sessions } = await setup();
    const phone = await service.login('camila@vantia.lab', 's3cret-pass');
    const desktop = await service.login('camila@vantia.lab', 's3cret-pass');
    await service.logout(phone.refreshToken);
    expect(sessions.rows.size).toBe(1);
    await expect(service.refresh(phone.refreshToken)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
    await expect(service.refresh(desktop.refreshToken)).resolves.toBeDefined();
  });

  it('is a no-op for a missing, garbage or already revoked token', async () => {
    const { service } = await setup();
    const { refreshToken } = await service.login(
      'camila@vantia.lab',
      's3cret-pass',
    );
    await service.logout(refreshToken);
    for (const token of [undefined, 'garbage', refreshToken]) {
      await expect(service.logout(token)).resolves.toBeUndefined();
    }
  });
});
