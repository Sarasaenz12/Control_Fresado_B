import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { DiscRecord } from '../domain/disc.js';
import { DiscsService } from './discs.service.js';
import { InMemoryDiscs } from './testing/in-memory-discs.js';
import { InMemoryUsers } from './testing/in-memory-users.js';
import type { DirectoryUser } from './user-directory.js';

const users: DirectoryUser[] = [
  { id: 'edgar', name: 'Edgar', role: 'TECHNICIAN', active: true },
  { id: 'camila', name: 'Camila', role: 'ADMIN', active: true },
  { id: 'old', name: 'Antiguo', role: 'TECHNICIAN', active: false },
];
const NOW = new Date('2026-12-11T15:00:00Z');

const disc = (id: string, over: Partial<DiscRecord> = {}): DiscRecord => ({
  id,
  referenceId: 'r1',
  referenceName: '98×18 A2',
  status: 'AVAILABLE',
  series: null,
  sequence: null,
  historicalCode: null,
  ...over,
});

function setupAt(now: Date, ...discs: DiscRecord[]) {
  const repo = new InMemoryDiscs(discs);
  return {
    service: new DiscsService(
      repo,
      new InMemoryUsers(users),
      'America/Bogota',
      () => now,
    ),
    repo,
  };
}

const setup = (...discs: DiscRecord[]) => setupAt(NOW, ...discs);

describe('DiscsService.suggestNumber', () => {
  it('suggests the first number of each series when it has no discs', async () => {
    const { service } = setup();
    expect(await service.suggestNumber('NUMERIC')).toEqual({
      series: 'NUMERIC',
      sequence: 228,
      number: '#228',
    });
    expect((await service.suggestNumber('PM')).number).toBe('PM10');
    expect((await service.suggestNumber('J')).number).toBe('J01');
  });

  it('suggests the next of the series, counting retired discs and ignoring other series', async () => {
    const { service } = setup(
      disc('a', { series: 'NUMERIC', sequence: 230, status: 'RETIRED' }),
      disc('b', { series: 'PM', sequence: 12 }),
      disc('c', { series: 'J', sequence: 3 }),
    );
    expect((await service.suggestNumber('NUMERIC')).number).toBe('#231');
    expect((await service.suggestNumber('PM')).number).toBe('PM13');
    expect((await service.suggestNumber('J')).number).toBe('J04');
  });
});

describe('DiscsService.numberAvailability', () => {
  it('says whether a number is free, held by another disc (retired too) or burned', async () => {
    const { service, repo } = setup(
      disc('a', { series: 'NUMERIC', sequence: 230, status: 'RETIRED' }),
      disc('b', { series: 'PM', sequence: 12 }),
    );
    repo.burned.push({
      series: 'NUMERIC',
      sequence: 229,
      reason: 'Mal escrito',
      discId: 'b',
      byId: 'camila',
    });
    expect(await service.numberAvailability('NUMERIC', 231)).toEqual({
      series: 'NUMERIC',
      sequence: 231,
      number: '#231',
      available: true,
      reason: null,
    });
    expect(await service.numberAvailability('NUMERIC', 230)).toMatchObject({
      number: '#230',
      available: false,
      reason: 'TAKEN',
    });
    expect(await service.numberAvailability('NUMERIC', 229)).toMatchObject({
      available: false,
      reason: 'BURNED',
    });
    // La misma secuencia en otra serie es otro número.
    expect(await service.numberAvailability('J', 12)).toMatchObject({
      number: 'J12',
      available: true,
    });
  });
});

describe('DiscsService.assignNumber', () => {
  it('gives an available disc its number', async () => {
    const { service } = setup(disc('a'));
    expect(await service.assignNumber('a', 'PM', 10)).toMatchObject({
      id: 'a',
      number: 'PM10',
      status: 'AVAILABLE',
    });
  });

  it('rejects a number already used in that series, even by a retired disc', async () => {
    const { service } = setup(
      disc('a'),
      disc('b', { series: 'NUMERIC', sequence: 240, status: 'RETIRED' }),
    );
    const error = await service
      .assignNumber('a', 'NUMERIC', 240)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'NUMBER_TAKEN' });
  });

  it('allows the same sequence in another series', async () => {
    const { service } = setup(
      disc('a'),
      disc('b', { series: 'PM', sequence: 10 }),
    );
    await expect(service.assignNumber('a', 'J', 10)).resolves.toMatchObject({
      number: 'J10',
    });
  });

  it('does not renumber a disc that already has a number (that is a correction)', async () => {
    const { service } = setup(disc('a', { series: 'PM', sequence: 10 }));
    await expect(service.assignNumber('a', 'PM', 11)).rejects.toMatchObject({
      code: 'DISC_ALREADY_NUMBERED',
    });
  });

  it.each(['IN_USE', 'RETIRED', 'DELETED'] as const)(
    'only numbers available discs, not %s ones',
    async (status) => {
      const { service } = setup(disc('a', { status }));
      const error = await service
        .assignNumber('a', 'PM', 10)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BusinessRuleViolation);
      expect(error).toMatchObject({ code: 'DISC_NOT_AVAILABLE' });
    },
  );

  it('reports an unknown disc as not found', async () => {
    const { service } = setup();
    await expect(service.assignNumber('nope', 'PM', 10)).rejects.toBeInstanceOf(
      NotFound,
    );
  });
});

describe('DiscsService.list / get', () => {
  it('lists discs with their number text, filtered by status, reference and unnumbered', async () => {
    const { service } = setup(
      disc('a', { series: 'PM', sequence: 10 }),
      disc('b'),
      disc('c', {
        status: 'RETIRED',
        referenceId: 'r2',
        series: 'NUMERIC',
        sequence: 230,
      }),
    );
    expect((await service.list({})).map((d) => d.number)).toEqual([
      'PM10',
      null,
      '#230',
    ]);
    expect((await service.list({ unnumbered: true })).map((d) => d.id)).toEqual(
      ['b'],
    );
    expect(
      (await service.list({ status: 'RETIRED' })).map((d) => d.id),
    ).toEqual(['c']);
    expect(
      (await service.list({ referenceId: 'r2' })).map((d) => d.id),
    ).toEqual(['c']);
  });

  it('exposes only what the screen needs', async () => {
    const { service } = setup(disc('a'));
    expect(await service.get('a')).toEqual({
      id: 'a',
      number: null,
      status: 'AVAILABLE',
      historicalCode: null,
      referenceId: 'r1',
      reference: '98×18 A2',
    });
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFound);
  });
});

describe('DiscsService.setHistoricalCode', () => {
  it('stores the code normalized and shows it in the disc', async () => {
    const { service } = setup(disc('a'));
    const view = await service.setHistoricalCode('a', '  #191jg ');
    expect(view.historicalCode).toBe('#191JG');
    expect(view.number).toBeNull(); // no es un número de serie
  });

  it('does not take part in any series: the suggestion ignores it', async () => {
    const { service } = setup(
      disc('a'),
      disc('b', { historicalCode: 'PM05' }),
      disc('c', { historicalCode: '#999' }),
    );
    await service.setHistoricalCode('a', '122 PMMA');
    expect((await service.suggestNumber('NUMERIC')).number).toBe('#228');
    expect((await service.suggestNumber('PM')).number).toBe('PM10');
  });

  it('refuses a code another disc already has, however it is written', async () => {
    const { service } = setup(
      disc('a'),
      disc('b', { historicalCode: '#191JG' }),
    );
    const error = await service
      .setHistoricalCode('a', '#191 jg'.replace(' ', ''))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'HISTORICAL_CODE_TAKEN' });
  });

  it('lets the same disc keep or clear its code', async () => {
    const { service } = setup(disc('a', { historicalCode: '#053' }));
    await expect(service.setHistoricalCode('a', '#053')).resolves.toMatchObject(
      { historicalCode: '#053' },
    );
    await expect(service.setHistoricalCode('a', null)).resolves.toMatchObject({
      historicalCode: null,
    });
    await expect(service.setHistoricalCode('a', '   ')).resolves.toMatchObject({
      historicalCode: null,
    });
  });

  it('reports an unknown disc as not found and does not touch deleted discs', async () => {
    const { service } = setup(disc('d', { status: 'DELETED' }));
    await expect(
      service.setHistoricalCode('nope', 'X1'),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(service.setHistoricalCode('d', 'X1')).rejects.toMatchObject({
      code: 'DISC_NOT_AVAILABLE',
    });
  });
});

describe('DiscsService.deliver', () => {
  const numbered = (over: Partial<DiscRecord> = {}) =>
    disc('a', { series: 'PM', sequence: 10, ...over });

  it('moves the disc to in use and opens a use period with who, when and to whom', async () => {
    const { service, repo } = setup(numbered());
    const view = await service.deliver('a', 'edgar', 'camila');
    expect(view).toEqual({
      discId: 'a',
      number: 'PM10',
      status: 'IN_USE',
      recipient: 'Edgar',
      deliveredAt: '2026-12-11T15:00:00.000Z',
    });
    expect(repo.uses).toEqual([
      {
        id: 1,
        discId: 'a',
        recipientId: 'edgar',
        deliveredById: 'camila',
        at: NOW,
      },
    ]);
    expect((await service.get('a')).status).toBe('IN_USE');
  });

  it('refuses a disc that has no number yet: Camila assigns it before delivering', async () => {
    const { service, repo } = setup(disc('a'));
    await expect(service.deliver('a', 'edgar', 'camila')).rejects.toMatchObject(
      { code: 'DISC_NOT_NUMBERED' },
    );
    expect(repo.uses).toHaveLength(0);
  });

  it.each(['IN_USE', 'RETIRED', 'DELETED'] as const)(
    'only an available disc can be delivered, not a %s one',
    async (status) => {
      const { service, repo } = setup(numbered({ status }));
      await expect(
        service.deliver('a', 'edgar', 'camila'),
      ).rejects.toMatchObject({ code: 'DISC_NOT_AVAILABLE' });
      expect(repo.uses).toHaveLength(0);
    },
  );

  it.each([
    ['an unknown person', 'nobody'],
    ['a deactivated user', 'old'],
    ['an administrator', 'camila'],
  ])('refuses %s as the recipient', async (_n, recipientId) => {
    const { service, repo } = setup(numbered());
    const error = await service
      .deliver('a', recipientId, 'camila')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BusinessRuleViolation);
    expect(error).toMatchObject({ code: 'RECIPIENT_INVALID' });
    expect(repo.uses).toHaveLength(0);
  });

  it('reports an unknown disc as not found and a second delivery as a conflict', async () => {
    const { service } = setup(numbered());
    await expect(
      service.deliver('nope', 'edgar', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
    await service.deliver('a', 'edgar', 'camila');
    await expect(service.deliver('a', 'edgar', 'camila')).rejects.toMatchObject(
      { code: 'DISC_NOT_AVAILABLE' },
    );
  });
});

describe('DiscsService.returnDisc', () => {
  async function delivered() {
    const ctx = setup(disc('a', { series: 'NUMERIC', sequence: 228 }));
    await ctx.service.deliver('a', 'edgar', 'camila'); // entregado el 2026-12-11
    return ctx;
  }

  it('exhausted: records the end date, retires the disc and it never returns to stock', async () => {
    const { service, repo } = await delivered();
    const view = await service.returnDisc(
      'a',
      '2026-12-11',
      'EXHAUSTED',
      'camila',
    );
    expect(view).toEqual({
      discId: 'a',
      number: '#228',
      status: 'RETIRED',
      outcome: 'EXHAUSTED',
      endDate: '2026-12-11',
    });
    expect(repo.uses[0]).toMatchObject({
      endDate: '2026-12-11',
      outcome: 'EXHAUSTED',
      returnedById: 'camila',
    });
    await expect(service.deliver('a', 'edgar', 'camila')).rejects.toMatchObject(
      { code: 'DISC_NOT_AVAILABLE' },
    );
  });

  it('reusable: becomes available again with the same number and the next delivery opens another period', async () => {
    const { service, repo } = await delivered();
    const view = await service.returnDisc(
      'a',
      '2026-12-11',
      'REUSABLE',
      'camila',
    );
    expect(view).toMatchObject({
      status: 'AVAILABLE',
      number: '#228',
      outcome: 'REUSABLE',
    });
    await service.deliver('a', 'edgar', 'camila');
    expect(repo.uses).toHaveLength(2);
    expect(repo.uses[0].endDate).toBe('2026-12-11');
    expect(repo.uses[1].endDate).toBeUndefined(); // el nuevo periodo está abierto
    expect((await service.get('a')).number).toBe('#228'); // no se creó otro número
  });

  it('only a disc in use can be returned', async () => {
    const { service } = setup(disc('a', { series: 'NUMERIC', sequence: 228 }));
    await expect(
      service.returnDisc('a', '2026-12-11', 'REUSABLE', 'camila'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_IN_USE' });
    await expect(
      service.returnDisc('nope', '2026-12-11', 'REUSABLE', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
  });

  describe('delivered at 8 p.m. in Bogota (already the next day in UTC)', () => {
    async function deliveredAtNight() {
      const ctx = setupAt(
        new Date('2026-12-12T01:00:00Z'),
        disc('a', { series: 'NUMERIC', sequence: 228 }),
      );
      await ctx.service.deliver('a', 'edgar', 'camila');
      return ctx.service;
    }

    it('can be returned that same day', async () => {
      const service = await deliveredAtNight();
      const view = await service.returnDisc(
        'a',
        '2026-12-11',
        'REUSABLE',
        'camila',
      );
      expect(view.endDate).toBe('2026-12-11');
    });

    it('rejects the day before and the day after', async () => {
      const service = await deliveredAtNight();
      await expect(
        service.returnDisc('a', '2026-12-10', 'REUSABLE', 'camila'),
      ).rejects.toMatchObject({ code: 'END_DATE_BEFORE_DELIVERY' });
      await expect(
        service.returnDisc('a', '2026-12-12', 'REUSABLE', 'camila'),
      ).rejects.toMatchObject({ code: 'END_DATE_IN_FUTURE' });
    });
  });

  it('rejects an end date before the delivery or in the future and changes nothing', async () => {
    const { service, repo } = await delivered();
    await expect(
      service.returnDisc('a', '2026-12-10', 'EXHAUSTED', 'camila'),
    ).rejects.toMatchObject({ code: 'END_DATE_BEFORE_DELIVERY' });
    await expect(
      service.returnDisc('a', '2026-12-20', 'EXHAUSTED', 'camila'),
    ).rejects.toMatchObject({ code: 'END_DATE_IN_FUTURE' });
    expect((await service.get('a')).status).toBe('IN_USE');
    expect(repo.uses[0].endDate).toBeUndefined();
  });

  it('a second return of the same disc is refused', async () => {
    const { service } = await delivered();
    await service.returnDisc('a', '2026-12-11', 'EXHAUSTED', 'camila');
    await expect(
      service.returnDisc('a', '2026-12-11', 'EXHAUSTED', 'camila'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_IN_USE' });
  });
});

describe('DiscsService.correctNumber', () => {
  const two = () =>
    setup(
      disc('a', { series: 'NUMERIC', sequence: 228 }),
      disc('b', { series: 'NUMERIC', sequence: 229 }),
    );

  it('moves the disc to a free number, burns the old one and keeps the disc id', async () => {
    const { service, repo } = two();
    const view = await service.correctNumber(
      'a',
      'NUMERIC',
      300,
      '  Se escribió mal   en el disco ',
      'camila',
    );
    expect(view).toMatchObject({ id: 'a', number: '#300' });
    expect(repo.burned).toEqual([
      {
        series: 'NUMERIC',
        sequence: 228,
        reason: 'Se escribió mal en el disco',
        discId: 'a',
        byId: 'camila',
      },
    ]);
  });

  it('a burned number is never reused: not by correction, not by assignment, not by the suggestion', async () => {
    const { service } = setup(
      disc('a', { series: 'NUMERIC', sequence: 228 }),
      disc('b', { series: 'NUMERIC', sequence: 300 }),
      disc('c'),
    );
    await service.correctNumber(
      'a',
      'NUMERIC',
      400,
      'Corrección de prueba',
      'camila',
    ); // quema el #228
    await expect(
      service.correctNumber('b', 'NUMERIC', 228, 'Volver al viejo', 'camila'),
    ).rejects.toMatchObject({ code: 'NUMBER_BURNED' });
    await expect(
      service.assignNumber('c', 'NUMERIC', 228),
    ).rejects.toMatchObject({ code: 'NUMBER_BURNED' });
    // si el mayor quemado fuera el último, la sugerencia tampoco lo reutiliza
    await service.correctNumber(
      'a',
      'NUMERIC',
      10,
      'Bajar por error de serie',
      'camila',
    ); // quema el #400
    expect((await service.suggestNumber('NUMERIC')).sequence).toBe(401);
  });

  it('refuses the number of another disc, retired ones included', async () => {
    const { service } = setup(
      disc('a', { series: 'NUMERIC', sequence: 228 }),
      disc('b', { series: 'NUMERIC', sequence: 229, status: 'RETIRED' }),
    );
    await expect(
      service.correctNumber('a', 'NUMERIC', 229, 'Quiero ese', 'camila'),
    ).rejects.toMatchObject({ code: 'NUMBER_TAKEN' });
  });

  it('can change the series too, and refuses the same number', async () => {
    const { service } = two();
    expect(
      await service.correctNumber(
        'a',
        'PM',
        10,
        'Era un disco de PMMA',
        'camila',
      ),
    ).toMatchObject({ number: 'PM10' });
    await expect(
      service.correctNumber('b', 'NUMERIC', 229, 'Sin cambio real', 'camila'),
    ).rejects.toMatchObject({ code: 'NUMBER_UNCHANGED' });
  });

  it('requires a reason', async () => {
    const { service, repo } = two();
    for (const reason of ['', '  ', 'x']) {
      await expect(
        service.correctNumber('a', 'NUMERIC', 300, reason, 'camila'),
      ).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    }
    expect(repo.burned).toHaveLength(0);
  });

  it('works on a disc that is in use, but not on an unnumbered, an unknown or a deleted one', async () => {
    const { service } = setup(
      disc('a', { series: 'NUMERIC', sequence: 228, status: 'IN_USE' }),
      disc('u'),
      disc('d', { series: 'NUMERIC', sequence: 229, status: 'DELETED' }),
    );
    expect(
      await service.correctNumber('a', 'NUMERIC', 300, 'Mal anotado', 'camila'),
    ).toMatchObject({ number: '#300', status: 'IN_USE' });
    await expect(
      service.correctNumber('u', 'NUMERIC', 301, 'Sin número aún', 'camila'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_NUMBERED' });
    await expect(
      service.correctNumber('d', 'NUMERIC', 302, 'Eliminado', 'camila'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_AVAILABLE' });
    await expect(
      service.correctNumber('nope', 'NUMERIC', 303, 'No existe', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
  });
});

describe('DiscsService.history', () => {
  it('returns the intake and every use, newest first, with names', async () => {
    const { service, repo } = setup(
      disc('d1', { series: 'NUMERIC', sequence: 228 }),
    );
    repo.intakes.set('d1', {
      id: 'i1',
      supplier: 'Proveedor Demo',
      invoiceNumber: 'FV-10',
      date: '2026-12-01',
    });
    await service.deliver('d1', 'edgar', 'camila');
    await service.returnDisc('d1', '2026-12-11', 'REUSABLE', 'camila');
    await service.deliver('d1', 'edgar', 'camila');

    const h = await service.history('d1');
    expect(h.intake).toEqual({
      id: 'i1',
      supplier: 'Proveedor Demo',
      invoiceNumber: 'FV-10',
      date: '2026-12-01',
    });
    expect(h.uses).toEqual([
      {
        deliveredAt: NOW.toISOString(),
        recipient: 'Edgar',
        deliveredBy: 'Camila',
        endedOn: null,
        outcome: null,
        returnedBy: null,
      },
      {
        deliveredAt: NOW.toISOString(),
        recipient: 'Edgar',
        deliveredBy: 'Camila',
        endedOn: '2026-12-11',
        outcome: 'REUSABLE',
        returnedBy: 'Camila',
      },
    ]);
  });

  it('a disc never delivered has no uses; an unknown disc is 404', async () => {
    const { service } = setup(disc('d1'));
    expect((await service.history('d1')).uses).toEqual([]);
    await expect(service.history('nope')).rejects.toBeInstanceOf(NotFound);
  });
});

describe('DiscsService.registerHistorical', () => {
  const old = {
    number: { series: 'NUMERIC' as const, sequence: 160 },
    code: null,
    referenceId: 'r1',
    area: 'LAB' as const,
    status: 'IN_USE' as const,
    deliveredOn: null,
    endedOn: null,
    notes: null,
  };

  it('keeps what is known, without intake, and never makes it available', async () => {
    const { service } = setup();
    const view = await service.registerHistorical(old);
    expect(view).toMatchObject({ number: '#160', status: 'IN_USE' });
    expect(await service.history(view.id)).toEqual({
      intake: null,
      historical: {
        area: 'LAB',
        deliveredOn: null,
        endedOn: null,
        notes: null,
      },
      uses: [],
    });
  });

  it('takes an old code instead of a number, and needs one of the two', async () => {
    const { service } = setup();
    const view = await service.registerHistorical({
      ...old,
      number: null,
      code: ' zr-00160 ',
    });
    expect(view).toMatchObject({ number: null, historicalCode: 'ZR-00160' });
    await expect(
      service.registerHistorical({ ...old, number: null, code: ' ' }),
    ).rejects.toMatchObject({ code: 'DISC_NUMBER_REQUIRED' });
  });

  it('rejects a taken number and dates that make no sense', async () => {
    const { service } = setup(disc('a', { series: 'NUMERIC', sequence: 160 }));
    await expect(service.registerHistorical(old)).rejects.toMatchObject({
      code: 'NUMBER_TAKEN',
    });
    await expect(
      service.registerHistorical({ ...old, deliveredOn: '2026-12-12' }),
    ).rejects.toMatchObject({ code: 'DATE_IN_FUTURE' });
  });

  it('can be returned even with only a code and without knowing its delivery', async () => {
    const { service } = setup();
    const { id } = await service.registerHistorical({
      ...old,
      number: null,
      code: 'ZR-1',
    });
    expect(
      await service.returnDisc(id, '2026-12-10', 'EXHAUSTED', 'camila'),
    ).toMatchObject({ number: 'ZR-1', status: 'RETIRED' });
    expect((await service.history(id)).historical?.endedOn).toBe('2026-12-10');
    await expect(
      service.returnDisc(id, '2026-12-10', 'EXHAUSTED', 'camila'),
    ).rejects.toMatchObject({ code: 'DISC_NOT_IN_USE' });
  });
});
