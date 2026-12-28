import { LoginThrottle } from '../../../common/security/login-throttle.js';
import { InMemoryClientsRegistry } from './testing/in-memory-clients-registry.js';
import { FakeHasher } from './testing/fake-hasher.js';
import { ClientAuthService } from './client-auth.service.js';
import { ClientProfiles } from './client-profiles.js';
import { ClientTokenService } from './client-token-service.js';
import { InMemoryClientSessions } from './testing/in-memory-client-sessions.js';
import { InMemoryClientAccounts } from './testing/in-memory-client-accounts.js';

/** Tokens legibles: aquí se prueban las reglas, no la criptografía. */
class FakeTokens extends ClientTokenService {
  issueAccess(accountId: string) {
    return Promise.resolve(`access|${accountId}`);
  }
  issueRefresh(accountId: string, sessionId: string) {
    return Promise.resolve(`refresh|${accountId}|${sessionId}`);
  }
  verifyAccess(token: string) {
    return Promise.resolve(token.split('|')[1]!);
  }
  verifyRefresh(token: string) {
    const [, accountId, sessionId] = token.split('|');
    return Promise.resolve({ accountId: accountId!, sessionId: sessionId! });
  }
}

const PASSWORD = 'una-clave-larga';
const doctora = {
  email: ' Doctora@Prueba.test ',
  password: PASSWORD,
  name: 'Dra. Prueba',
  type: 'DOCTOR' as const,
  rethus: '123-4567',
  address: null,
  phone: '300',
};

describe('ClientAuthService', () => {
  let accounts: InMemoryClientAccounts;
  let clients: InMemoryClientsRegistry;
  let profiles: ClientProfiles;
  let service: ClientAuthService;
  let now: Date;

  beforeEach(() => {
    now = new Date('2026-12-22T15:00:00Z');
    accounts = new InMemoryClientAccounts();
    clients = new InMemoryClientsRegistry();
    profiles = new ClientProfiles(accounts, clients);
    service = new ClientAuthService(
      accounts,
      new InMemoryClientSessions(),
      profiles,
      new FakeHasher(),
      new FakeTokens(),
      new LoginThrottle({
        maxFailures: 3,
        lockMs: 60_000,
        now: () => now.getTime(),
      }),
      3600,
      () => now,
    );
  });

  describe('register', () => {
    it('creates the account and its client record, and signs in at once', async () => {
      const session = await service.register(doctora);
      expect(session.accessToken).toMatch(/^access\|/);
      expect(session.client).toEqual({
        email: 'doctora@prueba.test',
        emailVerified: false,
        name: 'Dra. Prueba',
        type: 'DOCTOR',
        rethus: '1234567',
        address: null,
        phone: '300',
      });
      expect(await clients.list()).toMatchObject([
        { name: 'Dra. Prueba', email: 'doctora@prueba.test', type: 'DOCTOR' },
      ]);
      expect(accounts.all()[0]).toMatchObject({
        policyAcceptedAt: now,
        profile: null,
      });
    });

    it('does not let a doctor in without a ReTHUS; a dental technician has none', async () => {
      await expect(
        service.register({ ...doctora, rethus: ' ' }),
      ).rejects.toMatchObject({ code: 'CLIENT_RETHUS_REQUIRED' });
      expect(accounts.all()).toEqual([]);
      const { client } = await service.register({
        ...doctora,
        type: 'DENTAL_TECHNICIAN',
        rethus: null,
      });
      expect(client.type).toBe('DENTAL_TECHNICIAN');
    });

    it('rejects a short ReTHUS without leaving an account behind', async () => {
      await expect(
        service.register({ ...doctora, rethus: '12' }),
      ).rejects.toMatchObject({ code: 'CLIENT_RETHUS_INVALID' });
      expect(accounts.all()).toEqual([]);
    });

    it('rejects a second account with the same email', async () => {
      await service.register(doctora);
      await expect(
        service.register({ ...doctora, email: 'doctora@prueba.test' }),
      ).rejects.toMatchObject({ code: 'ACCOUNT_EXISTS', status: 409 });
      expect(await clients.list()).toHaveLength(1);
    });

    it('does not join a record that already has that email until it is confirmed', async () => {
      const record = await clients.create({
        name: 'Ana de Camila',
        type: 'DENTAL_TECHNICIAN',
        rethus: null,
        address: 'Calle privada',
        phone: '999',
        email: 'doctora@prueba.test',
      });
      const { client } = await service.register(doctora);
      // Entra y ve lo que ella misma escribió, nada de la ficha existente.
      expect(client).toMatchObject({ name: 'Dra. Prueba', address: null });
      expect(accounts.all()[0]).toMatchObject({ clientId: null });
      expect(await clients.findById(record.id)).toEqual(record);
    });
  });

  describe('login', () => {
    beforeEach(() => service.register(doctora));

    it('signs in ignoring case and spaces in the email', async () => {
      const { client } = await service.login('DOCTORA@prueba.test ', PASSWORD);
      expect(client.name).toBe('Dra. Prueba');
    });

    it('answers the same for a wrong password, an unknown email and a client turned off', async () => {
      const [record] = await clients.list();
      const wrong = { code: 'INVALID_CREDENTIALS' };
      await expect(
        service.login('doctora@prueba.test', 'otra'),
      ).rejects.toMatchObject(wrong);
      await expect(
        service.login('nadie@prueba.test', PASSWORD),
      ).rejects.toMatchObject(wrong);
      clients.turnOff(record!.id);
      await expect(
        service.login('doctora@prueba.test', PASSWORD),
      ).rejects.toMatchObject(wrong);
    });

    it('locks the email after several failures', async () => {
      for (let i = 0; i < 3; i++)
        await service.login('doctora@prueba.test', 'otra').catch(() => null);
      await expect(
        service.login('doctora@prueba.test', PASSWORD),
      ).rejects.toMatchObject({ code: 'TOO_MANY_ATTEMPTS' });
    });
  });

  describe('session', () => {
    it('renews, and stops renewing after logout', async () => {
      const { refreshToken } = await service.register(doctora);
      const renewed = await service.refresh(refreshToken);
      expect(renewed.client.name).toBe('Dra. Prueba');
      await service.logout(renewed.refreshToken);
      await expect(service.refresh(refreshToken)).rejects.toMatchObject({
        status: 401,
      });
    });

    it('does not renew an expired session nor one of a client turned off', async () => {
      const { refreshToken } = await service.register(doctora);
      const [record] = await clients.list();
      clients.turnOff(record!.id);
      await expect(service.refresh(refreshToken)).rejects.toMatchObject({
        status: 401,
      });
      clients.turnOn(record!.id);
      now = new Date(now.getTime() + 3601_000);
      await expect(service.refresh(refreshToken)).rejects.toMatchObject({
        status: 401,
      });
      await expect(service.refresh(undefined)).rejects.toMatchObject({
        status: 401,
      });
    });

    it('reads the current profile, as Camila may have corrected it', async () => {
      await service.register(doctora);
      const [account] = accounts.all();
      const [record] = await clients.list();
      clients.rename(record!.id, 'Dra. Corregida');
      expect(await profiles.byId(account!.id)).toMatchObject({
        name: 'Dra. Corregida',
      });
      clients.turnOff(record!.id);
      await expect(profiles.byId(account!.id)).rejects.toMatchObject({
        status: 401,
      });
      await expect(profiles.byId('nadie')).rejects.toMatchObject({
        status: 401,
      });
    });
  });
});
