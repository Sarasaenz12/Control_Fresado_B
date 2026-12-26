import { NotFound } from '../../../common/errors/domain-error.js';
import { VerificationService } from './verification.service.js';
import {
  InMemoryDiscDirectory,
  InMemoryOrderDirectory,
  InMemoryReprocesses,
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
        {
          id: 'rejected',
          workType: 'Carilla',
          pieces: 1,
          authorization: 'REJECTED',
        },
      ],
    },
    {
      id: 'clinic-order',
      area: 'CLINIC',
      procedures: [
        {
          id: 'bridge',
          workType: 'Puente',
          pieces: 3,
          authorization: 'AUTHORIZED',
        },
      ],
    },
  ]);
  const discs = new InMemoryDiscDirectory([
    { id: 'zr-228', series: 'NUMERIC', everDelivered: true },
    { id: 'j-01', series: 'J', everDelivered: true },
    { id: 'fresh', series: null, everDelivered: false },
  ]);
  return {
    service: new VerificationService(
      repo,
      new InMemoryReprocesses(),
      orders,
      discs,
      'America/Bogota',
      () => NOW,
    ),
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

  it('refuses to verify a rejected procedure, but not one waiting for a quote', async () => {
    const { service, repo } = setup();
    const verify = (procedureId: string) =>
      service.verify(
        'lab-order',
        procedureId,
        { discId: 'zr-228', pieces: 1 },
        'c',
      );
    await expect(verify('rejected')).rejects.toMatchObject({
      code: 'PROCEDURE_NOT_VERIFIABLE',
    });
    await verify('quote');
    expect(repo.rows.map((r) => r.procedureId)).toEqual(['quote']);
  });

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

describe('VerificationService.verifyMany', () => {
  const two = [
    { discId: 'zr-228', pieces: 2 },
    { discId: 'j-01', pieces: 1 },
  ];

  it('confirms at once every disc of a procedure, with the milling day and the notes', async () => {
    const { service, repo } = setup();
    const views = await service.verifyMany(
      'lab-order',
      'crown',
      { entries: two, milledOn: '2026-12-10', notes: '  Dos discos ' },
      'camila',
    );
    expect(views).toMatchObject([
      { discId: 'zr-228', pieces: 2, areaWarning: false },
      { discId: 'j-01', pieces: 1, areaWarning: true },
    ]);
    expect(
      views.every(
        (v) => v.milledOn === '2026-12-10' && v.notes === 'Dos discos',
      ),
    ).toBe(true);
    // El faltante se mide con todos los discos juntos: quedó completo, sin discrepancia intermedia.
    expect(repo.discrepancyChanges).toEqual([]);
    expect((await service.status('lab-order')).lines[0]).toMatchObject({
      status: 'VERIFIED',
      valid: 3,
    });
  });

  it('the milling day and the notes may be unknown', async () => {
    const [view] = await setup().service.verifyMany(
      'lab-order',
      'crown',
      { entries: [two[0]], notes: '   ' },
      'camila',
    );
    expect(view).toMatchObject({ milledOn: null, notes: null });
  });

  it('saves all the discs or none', async () => {
    const { service, repo } = setup();
    await expect(
      service.verifyMany(
        'lab-order',
        'crown',
        { entries: [two[0], { discId: 'fresh', pieces: 1 }] },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'DISC_NOT_DELIVERED' });
    await service.verify('lab-order', 'crown', two[1], 'c');
    await expect(
      service.verifyMany('lab-order', 'crown', { entries: two }, 'c'),
    ).rejects.toMatchObject({ code: 'VERIFICATION_EXISTS' });
    expect(repo.rows).toHaveLength(1);
  });

  it('refuses the same disc twice and a day that has not come', async () => {
    const { service, repo } = setup();
    await expect(
      service.verifyMany(
        'lab-order',
        'crown',
        { entries: [two[0], two[0]] },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'DISC_REPEATED' });
    await expect(
      service.verifyMany(
        'lab-order',
        'crown',
        { entries: two, milledOn: '2026-12-12' },
        'c',
      ),
    ).rejects.toMatchObject({ code: 'MILLED_IN_FUTURE' });
    expect(repo.rows).toHaveLength(0);
  });
});

describe('VerificationService.list', () => {
  it('404 for an unknown order', async () => {
    await expect(setup().service.list('nope')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});

describe('VerificationService.status', () => {
  it('starts pending, shows a shortage after a partial milling and goes on when the missing piece is added', async () => {
    const { service } = setup();
    expect((await service.status('lab-order')).status).toBe('PENDING');

    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 2 },
      'c',
    );
    const partial = await service.status('lab-order');
    expect(partial.status).toBe('DISCREPANCIES');
    expect(partial.lines.find((l) => l.procedureId === 'crown')).toMatchObject({
      requested: 3,
      valid: 2,
      discrepancy: 'SHORTAGE',
    });

    await service.verify(
      'lab-order',
      'crown',
      { discId: 'j-01', pieces: 1 },
      'c',
    ); // la pieza que faltaba
    const full = await service.status('lab-order');
    expect(full.status).toBe('PARTIAL'); // falta fresar el que se está cotizando
    expect(
      full.lines.find((l) => l.procedureId === 'crown')?.discrepancy,
    ).toBeNull();
  });

  it('404 for an unknown order', async () => {
    await expect(setup().service.status('nope')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});

describe('VerificationService.discrepancies', () => {
  it('lists, across orders, the procedures whose valid pieces differ from the requested ones', async () => {
    const { service } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 2 },
      'camila',
    );
    await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'j-01', pieces: 4 },
      'camila',
    );

    expect(await service.discrepancies()).toEqual([
      {
        orderId: 'clinic-order',
        orderNumber: 'clinic-order',
        client: 'Cliente',
        area: 'CLINIC',
        procedureId: 'bridge',
        workType: 'Puente',
        requested: 3,
        valid: 4,
        difference: 1,
        discrepancy: 'EXCESS',
        detectedAt: expect.any(String),
      },
      {
        orderId: 'lab-order',
        orderNumber: 'lab-order',
        client: 'Cliente',
        area: 'LAB',
        procedureId: 'crown',
        workType: 'Corona',
        requested: 3,
        valid: 2,
        difference: -1,
        discrepancy: 'SHORTAGE',
        detectedAt: expect.any(String),
      },
    ]);
  });

  it('a complete procedure, a reverted verification or an order never verified is not a discrepancy', async () => {
    const { service } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 3 },
      'camila',
    );
    const wrong = await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'j-01', pieces: 1 },
      'camila',
    );
    await service.revert(
      'clinic-order',
      wrong.id,
      'Disco equivocado',
      'camila',
    );

    expect(await service.discrepancies()).toEqual([]);
  });
});

describe('VerificationService.resolvedDiscrepancies', () => {
  it('lists what was corrected with the amounts it had, and when it appeared', async () => {
    const { service } = setup();
    const verify = (discId: string, pieces: number) =>
      service.verify('lab-order', 'crown', { discId, pieces }, 'camila');
    await verify('zr-228', 2);
    expect(await service.resolvedDiscrepancies()).toEqual([]);

    await verify('j-01', 1);

    expect(await service.discrepancies()).toEqual([]);
    expect(await service.resolvedDiscrepancies()).toEqual([
      {
        orderId: 'lab-order',
        orderNumber: 'lab-order',
        client: 'Cliente',
        area: 'LAB',
        procedureId: 'crown',
        workType: 'Corona',
        requested: 3,
        valid: 2,
        difference: -1,
        discrepancy: 'SHORTAGE',
        detectedAt: '2026-12-01T00:00:00.000Z',
        resolvedAt: '2026-12-02T00:00:00.000Z',
      },
    ]);
  });
});

describe('VerificationService.listByDisc', () => {
  it('lists every milling made with the disc, newest first, with its order; reverted ones included', async () => {
    const { service } = setup();
    const first = await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 2 },
      'camila',
    );
    await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'j-01', pieces: 1 },
      'camila',
    );
    const second = await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'zr-228', pieces: 1 },
      'camila',
    );
    await service.revert('lab-order', first.id, 'Disco equivocado', 'camila');

    const rows = await service.listByDisc('zr-228');
    expect(rows.map((r) => r.id)).toEqual([second.id, first.id]);
    expect(rows[0]).toMatchObject({
      orderNumber: 'clinic-order',
      client: 'Cliente',
      area: 'CLINIC',
      workType: 'Puente',
      pieces: 1,
      revertedAt: null,
    });
    expect(rows[1]).toMatchObject({
      workType: 'Corona',
      revertReason: 'Disco equivocado',
    });
  });

  it('an unknown disc is 404', async () => {
    const { service } = setup();
    await expect(service.listByDisc('nope')).rejects.toMatchObject({
      code: 'DISC_NOT_FOUND',
    });
  });
});

describe('VerificationService.overview', () => {
  it('counts every order by its verification status and lists the ones still to verify, newest first', async () => {
    const { service } = setup();
    const before = await service.overview();
    expect(before.counts).toEqual({
      PENDING: 2,
      PARTIAL: 0,
      DISCREPANCIES: 0,
      COMPLETE: 0,
      NOT_REQUIRED: 0,
    });
    expect(before.toVerify.map((o) => o.orderId)).toEqual([
      'clinic-order',
      'lab-order',
    ]);
    expect(before.toVerify[1]).toMatchObject({
      orderNumber: 'lab-order',
      client: 'Cliente',
      area: 'LAB',
      status: 'PENDING',
      requested: 4,
      valid: 0,
    });

    await service.verify(
      'clinic-order',
      'bridge',
      { discId: 'j-01', pieces: 3 },
      'camila',
    );
    const after = await service.overview();
    expect(after.counts).toMatchObject({ PENDING: 1, COMPLETE: 1 });
    expect(after.toVerify.map((o) => o.orderId)).toEqual(['lab-order']);
  });
});

describe('VerificationService — automatic discrepancy history', () => {
  it('verifying records when a discrepancy appears and when it resolves itself', async () => {
    const { service, repo } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 2 },
      'camila',
    );
    expect(repo.discrepancyChanges.at(-1)).toMatchObject({
      action: 'DISCREPANCY_DETECTED',
      procedureId: 'crown',
      after: { discrepancy: 'SHORTAGE', difference: -1 },
    });
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'j-01', pieces: 1 },
      'camila',
    );
    expect(repo.discrepancyChanges.at(-1)).toMatchObject({
      action: 'DISCREPANCY_RESOLVED',
      before: { discrepancy: 'SHORTAGE' },
      after: { discrepancy: null, valid: 3 },
    });
    expect(repo.discrepancyChanges).toHaveLength(2);
  });

  it('an exact verification records nothing', async () => {
    const { service, repo } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 3 },
      'camila',
    );
    expect(repo.discrepancyChanges).toHaveLength(0);
  });

  it('reverting records the discrepancy it brings back, and the one it clears', async () => {
    const { service, repo } = setup();
    await service.verify(
      'lab-order',
      'crown',
      { discId: 'zr-228', pieces: 3 },
      'camila',
    );
    const extra = await service.verify(
      'lab-order',
      'crown',
      { discId: 'j-01', pieces: 1 },
      'camila',
    );
    expect(repo.discrepancyChanges.at(-1)).toMatchObject({
      action: 'DISCREPANCY_DETECTED',
      after: { discrepancy: 'EXCESS' },
    });
    await service.revert('lab-order', extra.id, 'Disco equivocado', 'camila');
    expect(repo.discrepancyChanges.at(-1)).toMatchObject({
      action: 'DISCREPANCY_RESOLVED',
      before: { discrepancy: 'EXCESS' },
    });
  });
});
