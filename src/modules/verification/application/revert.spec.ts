import { ReprocessService } from './reprocess.service.js';
import { VerificationService } from './verification.service.js';
import {
  InMemoryDiscDirectory,
  InMemoryOrderDirectory,
  InMemoryReprocesses,
  InMemoryVerifications,
} from './testing/in-memory-verifications.js';

const NOW = new Date('2026-12-12T15:00:00Z');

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
      ],
    },
  ]);
  const discs = new InMemoryDiscDirectory([
    { id: 'd1', series: 'NUMERIC', everDelivered: true },
    { id: 'd2', series: 'PM', everDelivered: true },
  ]);
  const verification = new VerificationService(
    verifications,
    reprocesses,
    orders,
    discs,
    'America/Bogota',
    () => NOW,
  );
  const reprocess = new ReprocessService(
    reprocesses,
    verifications,
    orders,
    discs,
    () => NOW,
  );
  const original = await verification.verify(
    'o1',
    'crown',
    { discId: 'd1', pieces: 5 },
    'camila',
  );
  return { verification, reprocess, verifications, reprocesses, original };
};

describe('VerificationService.revert', () => {
  it('marks the record reverted with who, when and why, and keeps it', async () => {
    const { verification, original } = await setup();
    const view = await verification.revert(
      'o1',
      original.id,
      '  Disco   equivocado ',
      'camila',
    );
    expect(view).toMatchObject({
      id: original.id,
      pieces: 5,
      revertedAt: NOW.toISOString(),
      revertedById: 'camila',
      revertReason: 'Disco equivocado',
    });
    expect(await verification.list('o1')).toHaveLength(1);
  });

  it('stops counting the reverted milling in the order status', async () => {
    const { verification, original } = await setup();
    expect((await verification.status('o1')).lines[0]).toMatchObject({
      valid: 5,
    });
    await verification.revert('o1', original.id, 'Disco equivocado', 'camila');
    expect((await verification.status('o1')).lines[0]).toMatchObject({
      valid: 0,
    });
  });

  it('lets the same disc be verified again as the correction, keeping the original', async () => {
    const { verification, original } = await setup();
    await verification.revert('o1', original.id, 'Eran 3 piezas', 'camila');
    const corrected = await verification.verify(
      'o1',
      'crown',
      { discId: 'd1', pieces: 3 },
      'camila',
    );
    expect(corrected.id).not.toBe(original.id);
    expect(await verification.list('o1')).toHaveLength(2);
    expect((await verification.status('o1')).lines[0]).toMatchObject({
      valid: 3,
    });
  });

  it.each(['', '  ', 'ab', 'x'.repeat(201)])(
    'requires a reason of 3 to 200 characters (%j)',
    async (reason) => {
      const { verification, original } = await setup();
      await expect(
        verification.revert('o1', original.id, reason, 'camila'),
      ).rejects.toMatchObject({
        code: 'REVERT_REASON_REQUIRED',
      });
    },
  );

  it('cannot revert twice', async () => {
    const { verification, original } = await setup();
    await verification.revert('o1', original.id, 'Disco equivocado', 'camila');
    await expect(
      verification.revert('o1', original.id, 'Otra vez', 'camila'),
    ).rejects.toMatchObject({
      code: 'ALREADY_REVERTED',
    });
  });

  it('refuses while the milling has active reprocesses, and allows it once they are reverted', async () => {
    const { verification, reprocess, original } = await setup();
    const rep = await reprocess.register(
      'o1',
      'crown',
      {
        originalVerificationId: original.id,
        discId: 'd2',
        pieces: 1,
        reason: 'Fresa rota',
      },
      'camila',
    );
    await expect(
      verification.revert('o1', original.id, 'Disco equivocado', 'camila'),
    ).rejects.toMatchObject({
      code: 'VERIFICATION_HAS_REPROCESSES',
    });
    await reprocess.revert('o1', rep.id, 'Se registró por error', 'camila');
    await expect(
      verification.revert('o1', original.id, 'Disco equivocado', 'camila'),
    ).resolves.toBeDefined();
  });

  it('does not find a record of another order', async () => {
    const { verification, original } = await setup();
    await expect(
      verification.revert('other', original.id, 'Disco equivocado', 'camila'),
    ).rejects.toMatchObject({
      code: 'VERIFICATION_NOT_FOUND',
    });
  });
});

describe('ReprocessService.revert', () => {
  it('marks the reprocess reverted, keeps it, and stops it counting', async () => {
    const { verification, reprocess, original } = await setup();
    const rep = await reprocess.register(
      'o1',
      'crown',
      {
        originalVerificationId: original.id,
        discId: 'd2',
        pieces: 2,
        reason: 'Fresa rota',
      },
      'camila',
    );
    const view = await reprocess.revert(
      'o1',
      rep.id,
      'Se registró por error',
      'camila',
    );
    expect(view).toMatchObject({
      id: rep.id,
      revertedById: 'camila',
      revertReason: 'Se registró por error',
      revertedAt: NOW.toISOString(),
    });
    expect(await reprocess.list('o1')).toHaveLength(1);
    expect((await verification.status('o1')).lines[0]).toMatchObject({
      reprocessed: 0,
    });
  });

  it("requires a reason, cannot revert twice and does not find another order's record", async () => {
    const { reprocess, original } = await setup();
    const rep = await reprocess.register(
      'o1',
      'crown',
      {
        originalVerificationId: original.id,
        discId: 'd2',
        pieces: 1,
        reason: 'Fresa rota',
      },
      'camila',
    );
    await expect(
      reprocess.revert('o1', rep.id, 'no', 'camila'),
    ).rejects.toMatchObject({ code: 'REVERT_REASON_REQUIRED' });
    await expect(
      reprocess.revert('other', rep.id, 'Por error', 'camila'),
    ).rejects.toMatchObject({ code: 'REPROCESS_NOT_FOUND' });
    await reprocess.revert('o1', rep.id, 'Por error', 'camila');
    await expect(
      reprocess.revert('o1', rep.id, 'Por error', 'camila'),
    ).rejects.toMatchObject({ code: 'ALREADY_REVERTED' });
  });

  it('cannot register a reprocess on a reverted milling', async () => {
    const { verification, reprocess, original } = await setup();
    await verification.revert('o1', original.id, 'Disco equivocado', 'camila');
    await expect(
      reprocess.register(
        'o1',
        'crown',
        {
          originalVerificationId: original.id,
          discId: 'd2',
          pieces: 1,
          reason: 'Fresa rota',
        },
        'camila',
      ),
    ).rejects.toMatchObject({ code: 'VERIFICATION_REVERTED' });
  });
});
