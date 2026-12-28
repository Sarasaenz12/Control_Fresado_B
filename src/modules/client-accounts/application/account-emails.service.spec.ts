import { RecordingMailer } from '../../../common/mail/testing/recording-mailer.js';
import { LoginThrottle } from '../../../common/security/login-throttle.js';
import { AccountEmailsService } from './account-emails.service.js';
import { ClientProfiles } from './client-profiles.js';
import { FakeHasher } from './testing/fake-hasher.js';
import { InMemoryClientAccounts } from './testing/in-memory-client-accounts.js';
import { InMemoryClientSessions } from './testing/in-memory-client-sessions.js';
import { InMemoryClientsRegistry } from './testing/in-memory-clients-registry.js';
import { InMemoryEmailLinks } from './testing/in-memory-email-links.js';

const EMAIL = 'doctora@prueba.test';
const MINUTE = 60_000;
const profile = {
  name: 'Dra. Prueba',
  type: 'DOCTOR' as const,
  rethus: '1234567',
  address: null,
  phone: '300',
  email: EMAIL,
};

const setup = async () => {
  let now = new Date('2026-12-28T15:00:00Z');
  const accounts = new InMemoryClientAccounts();
  const clients = new InMemoryClientsRegistry();
  const sessions = new InMemoryClientSessions();
  const mailer = new RecordingMailer();
  const throttle = new LoginThrottle({ maxFailures: 1, lockMs: MINUTE });
  const profiles = new ClientProfiles(accounts, clients);
  const service = new AccountEmailsService(
    accounts,
    profiles,
    sessions,
    new InMemoryEmailLinks(),
    mailer,
    new FakeHasher(),
    throttle,
    'https://pedidos.demo.test/',
    () => now,
  );
  const register = (email = EMAIL) =>
    accounts.create({
      email,
      passwordHash: 'hash:vieja',
      policyAcceptedAt: now,
      profile: { ...profile, email },
    });
  const wait = (ms: number) => (now = new Date(now.getTime() + ms));
  const account = await register();
  return {
    accounts,
    clients,
    sessions,
    mailer,
    throttle,
    profiles,
    service,
    register,
    wait,
    account,
    now: () => now,
  };
};
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'sin error',
    (e: { code: string }) => e.code,
  );

describe('confirming the email', () => {
  it('sends a link to the catalog and confirms with it', async () => {
    const { service, mailer, account, accounts, now } = await setup();
    await service.sendConfirmation(account.id);
    expect(mailer.sent[0]!.to).toBe(EMAIL);
    expect(mailer.sent[0]!.text).toContain(
      'https://pedidos.demo.test/#/confirmar/',
    );
    await service.confirm(account.id, mailer.lastToken());
    expect(accounts.all()[0]!.emailVerifiedAt).toEqual(now());
    // Ya confirmado: ni repetir el enlace ni pedir otro hacen nada.
    await service.confirm(account.id, mailer.lastToken());
    await service.sendConfirmation(account.id);
    expect(mailer.sent).toHaveLength(1);
  });

  it('refuses the link of another account, an old one and an expired one', async () => {
    const { service, mailer, account, register, wait } = await setup();
    const other = await register('otra@prueba.test');
    await service.sendConfirmation(account.id);
    const first = mailer.lastToken();
    expect(await codeOf(service.confirm(other.id, first))).toBe(
      'EMAIL_LINK_INVALID',
    );
    expect(await codeOf(service.sendConfirmation(account.id))).toBe(
      'TOO_MANY_ATTEMPTS',
    );
    wait(MINUTE);
    await service.sendConfirmation(account.id);
    expect(await codeOf(service.confirm(account.id, first))).toBe(
      'EMAIL_LINK_INVALID',
    );
    wait(24 * 60 * MINUTE);
    expect(await codeOf(service.confirm(account.id, mailer.lastToken()))).toBe(
      'EMAIL_LINK_INVALID',
    );
  });

  it('joins the record Camila had with that email, filling only what was missing', async () => {
    const { service, mailer, account, clients, profiles } = await setup();
    await clients.create({
      name: 'Ficha de Camila',
      type: 'DOCTOR',
      rethus: null,
      address: 'Calle 1 # 2-3',
      phone: null,
      email: EMAIL,
    });
    await service.sendConfirmation(account.id);
    await service.confirm(account.id, mailer.lastToken());
    expect(await profiles.byId(account.id)).toMatchObject({
      name: 'Ficha de Camila',
      address: 'Calle 1 # 2-3',
      phone: '300',
      rethus: '1234567',
    });
  });

  it('keeps the type Camila gave: a dental technician does not get a ReTHUS', async () => {
    const { service, mailer, account, clients, profiles } = await setup();
    const type = 'DENTAL_TECHNICIAN' as const;
    await clients.create({ ...profile, type, rethus: null });
    await service.sendConfirmation(account.id);
    await service.confirm(account.id, mailer.lastToken());
    expect(await profiles.byId(account.id)).toMatchObject({
      type,
      rethus: null,
    });
  });

  it('creates the record if there was none anymore', async () => {
    const { service, mailer, account, clients } = await setup();
    await service.sendConfirmation(account.id);
    await service.confirm(account.id, mailer.lastToken());
    expect(await clients.list()).toMatchObject([{ email: EMAIL }]);
  });

  it('an unknown account has no session', async () => {
    const { service } = await setup();
    expect(await codeOf(service.sendConfirmation('nadie'))).toBe(
      'UNAUTHENTICATED',
    );
    expect(await codeOf(service.confirm('nadie', 'x'))).toBe('UNAUTHENTICATED');
  });
});

describe('forgotten password', () => {
  it('changes it, closes the sessions, unlocks the login and confirms the email', async () => {
    const t = await setup();
    const later = new Date(t.now().getTime() + 60 * MINUTE);
    const session = await t.sessions.open(t.account.id, later);
    t.throttle.recordFailure(EMAIL);
    await t.service.requestReset(' Doctora@Prueba.test');
    await t.service.reset(t.mailer.lastToken(), 'nueva-clave-larga');
    expect(t.accounts.all()[0]).toMatchObject({
      passwordHash: 'hash:nueva-clave-larga',
      emailVerifiedAt: t.now(),
    });
    expect(await t.sessions.renew(session, t.account.id, later, t.now())).toBe(
      false,
    );
    expect(t.throttle.lockedForMs(EMAIL)).toBe(0);
    expect(
      await codeOf(t.service.reset(t.mailer.lastToken(), 'otra-mas-larga')),
    ).toBe('EMAIL_LINK_INVALID');
  });

  it('says nothing about unknown emails, clients turned off or a repeated request', async () => {
    const { service, mailer, account, profiles, clients } = await setup();
    await service.requestReset('nadie@prueba.test');
    expect(mailer.sent).toHaveLength(0);
    await service.requestReset(EMAIL);
    await service.requestReset(EMAIL);
    expect(mailer.sent).toHaveLength(1);
    await profiles.createRecord(account);
    clients.turnOff((await clients.list())[0]!.id);
    await service.requestReset(EMAIL);
    expect(mailer.sent).toHaveLength(1);
  });

  it('expires in an hour and does not work as a confirmation link', async () => {
    const { service, mailer, account, wait } = await setup();
    await service.requestReset(EMAIL);
    const token = mailer.lastToken();
    expect(await codeOf(service.confirm(account.id, token))).toBe(
      'EMAIL_LINK_INVALID',
    );
    wait(60 * MINUTE);
    expect(await codeOf(service.reset(token, 'nueva-clave-larga'))).toBe(
      'EMAIL_LINK_INVALID',
    );
  });
});

describe('profile', () => {
  it('changes the contact data in the record, or in the account while it has none', async () => {
    const { profiles, account, clients, accounts } = await setup();
    const change = { name: ' Dra.  Otra ', address: null, phone: '301' };
    expect(await profiles.update(account.id, change)).toMatchObject({
      name: 'Dra. Otra',
      phone: '301',
      rethus: '1234567',
    });
    await profiles.createRecord((await accounts.findById(account.id))!);
    await profiles.update(account.id, { ...change, address: 'Demo' });
    expect(await clients.list()).toMatchObject([
      { name: 'Dra. Otra', address: 'Demo', email: EMAIL },
    ]);
  });
});
