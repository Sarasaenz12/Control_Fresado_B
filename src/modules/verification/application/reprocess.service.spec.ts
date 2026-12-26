import { ReprocessService } from './reprocess.service.js';
import { VerificationService } from './verification.service.js';
import {
  InMemoryDiscDirectory,
  InMemoryOrderDirectory,
  InMemoryReprocesses,
  InMemoryVerifications,
} from './testing/in-memory-verifications.js';

const NOW = new Date('2026-12-11T15:00:00Z');

const setup = async () => {
  const verifications = new InMemoryVerifications();
  const reprocesses = new InMemoryReprocesses();
  const orders = new InMemoryOrderDirectory([
    {
      id: 'o1',
      area: 'LAB',
      procedures: [
        {
          id: 'crown',
          workType: 'Corona',
          pieces: 3,
          authorization: 'AUTHORIZED',
        },
        {
          id: 'quote',
          workType: 'Apoyo',
          pieces: 1,
          authorization: 'PENDING_QUOTE',
        },
      ],
    },
  ]);
  const discs = new InMemoryDiscDirectory([
    { id: 'd1', series: 'NUMERIC', everDelivered: true },
    { id: 'd2', series: 'PM', everDelivered: true },
    { id: 'fresh', series: null, everDelivered: false },
  ]);
  const verification = new VerificationService(
    verifications,
    reprocesses,
    orders,
    discs,
    'America/Bogota',
    () => NOW,
  );
  const original = await verification.verify(
    'o1',
    'crown',
    { discId: 'd1', pieces: 3 },
    'camila',
  );
  const service = new ReprocessService(
    reprocesses,
    verifications,
    orders,
    discs,
    () => NOW,
  );
  const input = {
    originalVerificationId: original.id,
    discId: 'd2',
    pieces: 1,
    reason: 'Fresa rota en la pieza',
  };
  return { service, verification, verifications, reprocesses, original, input };
};

describe('ReprocessService.register', () => {
  it('records the reprocess with its reason, linked to the order, procedure, original milling and disc', async () => {
    const { service, original, input } = await setup();
    const view = await service.register('o1', 'crown', input, 'camila');
    expect(view).toMatchObject({
      orderId: 'o1',
      procedureId: 'crown',
      originalVerificationId: original.id,
      discId: 'd2',
      pieces: 1,
      reason: 'Fresa rota en la pieza',
      createdById: 'camila',
      createdAt: NOW.toISOString(),
    });
    expect(await service.list('o1')).toHaveLength(1);
  });

  it('records several discs at once, all or none', async () => {
    const { service, reprocesses, original } = await setup();
    const many = (discIds: string[]) =>
      service.registerMany(
        'o1',
        'crown',
        {
          originalVerificationId: original.id,
          reason: 'Se fracturó',
          entries: discIds.map((discId) => ({ discId, pieces: 1 })),
        },
        'camila',
      );
    await expect(many(['d1', 'fresh'])).rejects.toMatchObject({
      code: 'DISC_NOT_DELIVERED',
    });
    await expect(many(['d1', 'd1'])).rejects.toMatchObject({
      code: 'DISC_REPEATED',
    });
    expect(reprocesses.rows).toHaveLength(0);
    expect(await many(['d1', 'd2'])).toMatchObject([
      { discId: 'd1', reason: 'Se fracturó' },
      { discId: 'd2', reason: 'Se fracturó' },
    ]);
  });

  it('keeps the original milling untouched', async () => {
    const { service, verifications, original, input } = await setup();
    await service.register('o1', 'crown', input, 'camila');
    expect(verifications.rows).toEqual([
      expect.objectContaining({ id: original.id, pieces: 3, discId: 'd1' }),
    ]);
  });

  it('never counts the same piece twice: valid pieces stay, physical pieces grow', async () => {
    const { service, verification, input } = await setup();
    await service.register('o1', 'crown', input, 'camila');
    const status = await verification.status('o1');
    expect(status.lines[0]).toMatchObject({
      valid: 3,
      reprocessed: 1,
      status: 'VERIFIED',
    });
    expect(status.progress).toMatchObject({ valid: 3, physical: 4 });
  });

  it('requires a reason', async () => {
    const { service, reprocesses, input } = await setup();
    for (const reason of ['', '  ', 'ab']) {
      await expect(
        service.register('o1', 'crown', { ...input, reason }, 'c'),
      ).rejects.toMatchObject({ code: 'REPROCESS_REASON_REQUIRED' });
    }
    expect(reprocesses.rows).toHaveLength(0);
  });

  it('refuses an original milling that belongs to another procedure or does not exist', async () => {
    const { service, input } = await setup();
    await expect(
      service.register('o1', 'quote', input, 'c'),
    ).rejects.toMatchObject({ code: 'VERIFICATION_NOT_FOUND' });
    await expect(
      service.register(
        'o1',
        'crown',
        { ...input, originalVerificationId: 'nope' },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'VERIFICATION_NOT_FOUND' });
  });

  it('refuses a disc never delivered, and unknown order, procedure or disc', async () => {
    const { service, input } = await setup();
    await expect(
      service.register('o1', 'crown', { ...input, discId: 'fresh' }, 'c'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_DELIVERED' });
    await expect(
      service.register('o1', 'crown', { ...input, discId: 'nope' }, 'c'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_FOUND' });
    await expect(
      service.register('nope', 'crown', input, 'c'),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(
      service.register('o1', 'nope', input, 'c'),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
  });
});

describe('ReprocessService.list', () => {
  it('404 for an unknown order', async () => {
    const { service } = await setup();
    await expect(service.list('nope')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});

describe('ReprocessService.listAll', () => {
  it('lists every reprocess, newest first, with its order and procedure', async () => {
    const { service, original } = await setup();
    const first = await service.register(
      'o1',
      'crown',
      {
        originalVerificationId: original.id,
        discId: 'd1',
        pieces: 1,
        reason: 'Se fracturó',
      },
      'camila',
    );
    const second = await service.register(
      'o1',
      'crown',
      {
        originalVerificationId: original.id,
        discId: 'd2',
        pieces: 1,
        reason: 'Color equivocado',
      },
      'camila',
    );
    await service.revert('o1', first.id, 'Registro duplicado', 'camila');

    const all = await service.listAll();

    expect(all.map((r) => r.id)).toEqual([second.id, first.id]);
    expect(all[0]).toMatchObject({
      orderNumber: 'o1',
      client: 'Cliente',
      area: 'LAB',
      workType: 'Corona',
      reason: 'Color equivocado',
      discId: 'd2',
      originalDiscId: original.discId,
    });
    expect(all[1]).toMatchObject({ revertReason: 'Registro duplicado' });
  });
});

describe('ReprocessService.listByDisc', () => {
  it('lists the reprocesses made with the disc, newest first, with their order', async () => {
    const { service, original } = await setup();
    const register = (discId: string, reason: string) =>
      service.register(
        'o1',
        'crown',
        { originalVerificationId: original.id, discId, pieces: 1, reason },
        'camila',
      );
    const first = await register('d1', 'Se fracturó');
    await register('d2', 'Color equivocado');
    const third = await register('d1', 'Poro en la pieza');

    const rows = await service.listByDisc('d1');
    expect(rows.map((r) => r.id)).toEqual([third.id, first.id]);
    expect(rows[0]).toMatchObject({ orderNumber: 'o1', workType: 'Corona' });
  });
});
