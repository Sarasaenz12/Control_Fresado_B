import { SignJWT } from 'jose';
import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { JoseTokenService } from './jose-token.service.js';

const config = {
  accessSecret: 'a'.repeat(32),
  refreshSecret: 'r'.repeat(32),
  accessTtlSeconds: 900,
  refreshTtlSeconds: 604_800,
};

describe('JoseTokenService', () => {
  const tokens = new JoseTokenService(config);

  it('round-trips the access claims', async () => {
    const token = await tokens.issueAccess({ userId: 'u1', role: 'ADMIN' });
    await expect(tokens.verifyAccess(token)).resolves.toEqual({
      userId: 'u1',
      role: 'ADMIN',
    });
  });

  it('round-trips the refresh token', async () => {
    const token = await tokens.issueRefresh('u1', 's1');
    await expect(tokens.verifyRefresh(token)).resolves.toEqual({
      userId: 'u1',
      sessionId: 's1',
    });
  });

  it('a refresh token cannot be used as an access token, nor the reverse', async () => {
    const refresh = await tokens.issueRefresh('u1', 's1');
    const access = await tokens.issueAccess({ userId: 'u1', role: 'ADMIN' });
    await expect(tokens.verifyAccess(refresh)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
    await expect(tokens.verifyRefresh(access)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('rejects garbage and tokens signed with another secret', async () => {
    await expect(tokens.verifyAccess('not-a-token')).rejects.toBeInstanceOf(
      Unauthenticated,
    );
    const forged = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('x'.repeat(32)));
    await expect(tokens.verifyAccess(forged)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('rejects an expired token', async () => {
    const expired = new JoseTokenService({ ...config, accessTtlSeconds: -10 });
    const token = await expired.issueAccess({ userId: 'u1', role: 'ADMIN' });
    await expect(tokens.verifyAccess(token)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('rejects an access token whose role is not a known one', async () => {
    const odd = await new SignJWT({ role: 'ROOT' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(config.accessSecret));
    await expect(tokens.verifyAccess(odd)).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });
});
