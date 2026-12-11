import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { DiscRecord } from '../domain/disc.js';
import { DiscsService } from './discs.service.js';
import { InMemoryDiscs } from './testing/in-memory-discs.js';

const disc = (id: string, over: Partial<DiscRecord> = {}): DiscRecord => ({
  id,
  referenceId: 'r1',
  referenceName: '98×18 A2',
  status: 'AVAILABLE',
  series: null,
  sequence: null,
  ...over,
});

function setup(...discs: DiscRecord[]) {
  const repo = new InMemoryDiscs(discs);
  return { service: new DiscsService(repo), repo };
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
      referenceId: 'r1',
      reference: '98×18 A2',
    });
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFound);
  });
});
