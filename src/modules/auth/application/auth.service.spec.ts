import {
  Unauthenticated,
  TooManyAttempts,
} from '../../../common/errors/domain-error.js';
import { BcryptPasswordHasher } from '../../../common/security/password-hasher.js';
import { UsersLookup, type UserRecord } from '../../users/index.js';
import { LoginThrottle } from '../domain/login-throttle.js';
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
    createdAt: new Date(0),
  };
  const retired: UserRecord = {
    ...camila,
    id: 'u-retired',
    email: 'retired@vantia.lab',
    active: false,
  };
  let now = 0;
  const service = new AuthService(
    new InMemoryUsers([camila, retired]),
    hasher,
    tokens,
    new LoginThrottle({ maxFailures: 3, lockMs: 60_000, now: () => now }),
  );
  return { service, advance: (ms: number) => (now += ms) };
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
    const token = await tokens.issueRefresh('u-retired');
    await expect(service.refresh(token)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });
});
