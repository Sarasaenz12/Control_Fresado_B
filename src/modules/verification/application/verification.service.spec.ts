import { NotFound } from '../../../common/errors/domain-error.js';
import { VerificationService } from './verification.service.js';
import {
  InMemoryDiscDirectory,
  InMemoryOrderDirectory,
  InMemoryVerifications,
} from './testing/in-memory-verifications.js';

const NOW = new Date('2026-12-11T15:00:00Z');

const setup = () => {
  const repo = new InMemoryVerifications();
  const orders = new InMemoryOrderDirectory([
    {
      id: 'lab-order',
      area: 'LAB',
      procedures: [
        { id: 'crown', authorization: 'AUTHORIZED' },
        { id: 'quote', authorization: 'PENDING_QUOTE' },
        { id: 'rejected', authorization: 'REJECTED' },
      ],
    },
    {
      id: 'clinic-order',
      area: 'CLINIC',
      procedures: [{ id: 'bridge', authorization: 'AUTHORIZED' }],
    },
  ]);
  const discs = new InMemoryDiscDirectory([
    { id: 'zr-228', series: 'NUMERIC', everDelivered: true },
    { id: 'j-01', series: 'J', everDelivered: true },
    { id: 'fresh', series: null, everDelivered: false },
  ]);
  return {
    service: new VerificationService(repo, orders, discs, () => NOW),
    repo,
  };
};

describe('VerificationService.verify', () => {
  it('confirms the valid pieces of a procedure made with a disc, by its internal id', async () => {
    const { service, repo } = setup();
    const view = await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 3 },
      'camila',
    );
    expect(view).toMatchObject({
      orderId: 'lab-order',
      procedureId: 'crown',
      discId: 'zr-228',
      pieces: 3,
      areaWarning: false,
      discArea: 'LAB',
      orderArea: 'LAB',
      verifiedById: 'camila',
      verifiedAt: NOW.toISOString(),
    });
    expect(repo.rows).toHaveLength(1);
  });

  it('warns but does not block when the disc was for the other area, and keeps both areas', async () => {
    const { service } = setup();
    const view = await service.verify(
      'lab-order',
      'crown',
      { discId: 'j-01', pieces: 1 },
      'camila',
    );
    expect(view).toMatchObject({
      areaWarning: true,
      discArea: 'CLINIC',
      orderArea: 'LAB',
    });
  });

  it('counts by the order area, not the disc area', async () => {
    const { service } = setup();
    const view = await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'zr-228', pieces: 3 },
      'camila',
    );
    expect(view.orderArea).toBe('CLINIC');
    expect(view.areaWarning).toBe(true);
  });

  it.each(['quote', 'rejected'])(
    'refuses to verify a %s procedure',
    async (procedureId) => {
      const { service, repo } = setup();
      await expect(
        service.verify(
          'lab-order',
          procedureId,
          { discId: 'zr-228', pieces: 1 },
          'c',
        ),
      ).rejects.toMatchObject({
        code: 'PROCEDURE_NOT_VERIFIABLE',
      });
      expect(repo.rows).toHaveLength(0);
    },
  );

  it('refuses a disc that never left for production', async () => {
    const { service } = setup();
    await expect(
      service.verify('lab-order', 'crown', { discId: 'fresh', pieces: 1 }, 'c'),
    ).rejects.toMatchObject({
      code: 'DISC_NOT_DELIVERED',
    });
  });

  it('404 for an unknown order, a procedure of another order and an unknown disc', async () => {
    const { service } = setup();
    await expect(
      service.verify('nope', 'crown', { discId: 'zr-228', pieces: 1 }, 'c'),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(
      service.verify(
        'lab-order',
        'bridge',
        { discId: 'zr-228', pieces: 1 },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
    await expect(
      service.verify('lab-order', 'crown', { discId: 'nope', pieces: 1 }, 'c'),
    ).rejects.toBeInstanceOf(NotFound);
  });

  it('the same procedure with the same disc cannot be confirmed twice (no double counting)', async () => {
    const { service, repo } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 1 },
      'c',
    );
    await expect(
      service.verify(
        'lab-order',
        'crown',
        { discId: 'zr-228', pieces: 1 },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'VERIFICATION_EXISTS' });
    expect(repo.rows).toHaveLength(1);
  });

  it('one procedure can be done with several discs', async () => {
    const { service } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 1 },
      'c',
    );
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'j-01', pieces: 2 },
      'c',
    );
    expect((await service.list('lab-order')).map((v) => v.pieces)).toEqual([
      1, 2,
    ]);
  });
});

describe('VerificationService.list', () => {
  it('404 for an unknown order', async () => {
    await expect(setup().service.list('nope')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});
