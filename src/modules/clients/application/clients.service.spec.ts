import { ClientsService, type ClientInput } from './clients.service.js';
import { InMemoryClients } from './testing/in-memory-clients.js';

const input = (over: Partial<ClientInput> = {}): ClientInput => ({
  name: 'Dra. Prueba',
  type: 'DOCTOR',
  rethus: null,
  address: null,
  phone: null,
  email: null,
  ...over,
});
const camila = { canReclassify: true };
const setup = () => new ClientsService(new InMemoryClients());
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'sin error',
    (e: { code: string }) => e.code,
  );

describe('ClientsService', () => {
  it('adds a client without email, active from the start', async () => {
    expect(await setup().create(input({ name: ' Dra.  Prueba ' }))).toEqual({
      id: expect.any(String),
      code: 'CD001',
      name: 'Dra. Prueba',
      type: 'DOCTOR',
      rethus: null,
      address: null,
      phone: null,
      email: null,
      active: true,
    });
  });

  it('several clients may have no email, but the same email is the same person', async () => {
    const service = setup();
    await service.create(input());
    await service.create(input({ name: 'Otro' }));
    await service.create(input({ name: 'Con correo', email: 'a@prueba.test' }));
    expect(
      await codeOf(service.create(input({ email: 'A@Prueba.test' }))),
    ).toBe('CLIENT_EMAIL_EXISTS');
  });

  it('changes only what is sent and can switch the client off', async () => {
    const service = setup();
    const { id } = await service.create(input({ phone: '300 000 0000' }));
    expect(
      await service.update(
        id,
        { address: 'Calle 1 # 2-3', active: false },
        camila,
      ),
    ).toMatchObject({
      name: 'Dra. Prueba',
      phone: '300 000 0000',
      address: 'Calle 1 # 2-3',
      active: false,
    });
  });

  it('keeps the code when the client changes type', async () => {
    const service = setup();
    const { id } = await service.create(input());
    expect(
      await service.update(id, { type: 'DENTAL_TECHNICIAN' }, camila),
    ).toMatchObject({ type: 'DENTAL_TECHNICIAN', code: 'CD001' });
  });

  it('checks the whole record after a change, not only what was sent', async () => {
    const service = setup();
    const { id } = await service.create(input({ rethus: '1234567' }));
    expect(
      await codeOf(service.update(id, { type: 'DENTAL_TECHNICIAN' }, camila)),
    ).toBe('CLIENT_RETHUS_NOT_ALLOWED');
    expect(
      await service.update(
        id,
        { type: 'DENTAL_TECHNICIAN', rethus: null },
        camila,
      ),
    ).toMatchObject({ type: 'DENTAL_TECHNICIAN', rethus: null });
  });

  it('only Camila changes the type or the ReTHUS; the rest anyone who edits', async () => {
    const service = setup();
    const { id } = await service.create(input({ rethus: '1234567' }));
    const leidy = { canReclassify: false };
    const change = (patch: Partial<ClientInput>) =>
      service.update(id, patch, leidy);
    await expect(change({ rethus: '7654321' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      change({ type: 'DENTAL_TECHNICIAN', rethus: null }),
    ).rejects.toMatchObject({ status: 403 });
    // La pantalla envía la ficha completa: lo que no cambió no estorba.
    expect(
      await change({ type: 'DOCTOR', rethus: '123-4567', phone: '300' }),
    ).toMatchObject({ phone: '300', rethus: '1234567' });
  });

  it('refuses a wrong ReTHUS on creation and an unknown client', async () => {
    const service = setup();
    expect(await codeOf(service.create(input({ rethus: '123' })))).toBe(
      'CLIENT_RETHUS_INVALID',
    );
    expect(await codeOf(service.get('nope'))).toBe('CLIENT_NOT_FOUND');
    expect(
      await codeOf(service.update('nope', { active: false }, camila)),
    ).toBe('CLIENT_NOT_FOUND');
  });

  it('lists by name, without minding accents or capitals', async () => {
    const service = setup();
    for (const name of ['Zoe', 'álvaro', 'Beto'])
      await service.create(input({ name }));
    expect((await service.list()).map((c) => c.name)).toEqual([
      'álvaro',
      'Beto',
      'Zoe',
    ]);
  });
});
