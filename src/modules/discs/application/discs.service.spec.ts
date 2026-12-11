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

function setup(...discs: DiscRecord[]) {
  const repo = new InMemoryDiscs(discs);
  return {
    service: new DiscsService(repo, new InMemoryUsers(users), () => NOW),
    repo,
  };
}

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
