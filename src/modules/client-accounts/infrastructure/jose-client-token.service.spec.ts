import { JoseTokenService } from '../../auth/infrastructure/jose-token.service.js';
import { JoseClientTokenService } from './jose-client-token.service.js';

const config = {
  accessSecret: 'a'.repeat(32),
  refreshSecret: 'r'.repeat(32),
  accessTtlSeconds: 900,
  refreshTtlSeconds: 3600,
};
const denied = { status: 401 };

describe('JoseClientTokenService', () => {
  const clients = new JoseClientTokenService(config);
  const workers = new JoseTokenService(config);

  it('reads back its own tokens', async () => {
    expect(await clients.verifyAccess(await clients.issueAccess('a1'))).toBe(
      'a1',
    );
    expect(
      await clients.verifyRefresh(await clients.issueRefresh('a1', 's1')),
    ).toEqual({ accountId: 'a1', sessionId: 's1' });
  });

  it('never accepts a token of one kind as the other', async () => {
    const access = await clients.issueAccess('a1');
    await expect(clients.verifyRefresh(access)).rejects.toMatchObject(denied);
    const refresh = await clients.issueRefresh('a1', 's1');
    await expect(clients.verifyAccess(refresh)).rejects.toMatchObject(denied);
  });

  it('shares no token with the workers app, though both use the same secrets', async () => {
    const worker = { userId: 'a1', role: 'ADMIN' as const };
    await expect(
      clients.verifyAccess(await workers.issueAccess(worker)),
    ).rejects.toMatchObject(denied);
    await expect(
      clients.verifyRefresh(await workers.issueRefresh('a1', 's1')),
    ).rejects.toMatchObject(denied);
    await expect(
      workers.verifyAccess(await clients.issueAccess('a1')),
    ).rejects.toMatchObject(denied);
    await expect(
      workers.verifyRefresh(await clients.issueRefresh('a1', 's1')),
    ).rejects.toMatchObject(denied);
  });
});
