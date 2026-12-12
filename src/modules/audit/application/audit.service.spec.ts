import type { AuditRecord } from './ports.js';
import { AuditService } from './audit.service.js';
import { InMemoryAudit } from './testing/in-memory-audit.js';

const row = (id: string, over: Partial<AuditRecord> = {}): AuditRecord => ({
  id,
  occurredAt: new Date('2026-12-11T15:00:00Z'),
  actorId: 'camila',
  actorName: 'Camila',
  action: 'DISC_DELIVERED',
  entity: 'Disc',
  entityId: 'd1',
  before: { status: 'AVAILABLE' },
  after: { status: 'IN_USE' },
  reason: null,
  ...over,
});

const setup = (rows: AuditRecord[]) =>
  new AuditService(new InMemoryAudit(rows), 'America/Bogota');
const q = { limit: 50, offset: 0 };

describe('AuditService.list', () => {
  const rows = [
    row('1'),
    row('2', {
      actorId: 'edgar',
      actorName: 'Edgar',
      action: 'PRODUCTION_STATE_CHANGED',
      entity: 'OrderProcedure',
      entityId: 'p1',
      occurredAt: new Date('2026-12-11T16:00:00Z'),
    }),
    row('3', {
      actorId: null,
      actorName: null,
      action: 'ORDER_CREATED',
      entity: 'Order',
      entityId: 'o1',
      occurredAt: new Date('2026-12-10T10:00:00Z'),
    }),
  ];

  it('lists newest first, with who, what, when, before/after and reason', async () => {
    const { items, total } = await setup(rows).list(q);
    expect(total).toBe(3);
    expect(items.map((i) => i.id)).toEqual(['2', '1', '3']);
    expect(items[1]).toMatchObject({
      actorName: 'Camila',
      before: { status: 'AVAILABLE' },
      after: { status: 'IN_USE' },
      occurredAt: '2026-12-11T15:00:00.000Z',
    });
  });

  it('shows the system as a null actor, not as a person', async () => {
    const { items } = await setup(rows).list({ ...q, entity: 'Order' });
    expect(items).toEqual([
      expect.objectContaining({ actorId: null, actorName: null }),
    ]);
  });

  it.each([
    [{ actorId: 'edgar' }, ['2']],
    [{ action: 'DISC_DELIVERED' }, ['1']],
    [{ entity: 'Disc', entityId: 'd1' }, ['1']],
  ])('filters by %j', async (filter, ids) => {
    const { items } = await setup(rows).list({ ...q, ...filter });
    expect(items.map((i) => i.id)).toEqual(ids);
  });

  it('filters by lab-day range, inclusive of both days (Bogotá is UTC-5)', async () => {
    const day = await setup(rows).list({
      ...q,
      from: '2026-12-11',
      to: '2026-12-11',
    });
    expect(day.items.map((i) => i.id)).toEqual(['2', '1']);
    const late = setup([
      row('9', { occurredAt: new Date('2026-12-12T02:30:00Z') }),
    ]); // 21:30 del 11-dic en Bogotá
    expect(
      (await late.list({ ...q, from: '2026-12-11', to: '2026-12-11' })).total,
    ).toBe(1);
  });

  it('pages the results', async () => {
    const page = await setup(rows).list({ limit: 1, offset: 1 });
    expect(page.total).toBe(3);
    expect(page.items.map((i) => i.id)).toEqual(['1']);
  });

  it('refuses a bad date or a reversed range', async () => {
    const svc = setup(rows);
    await expect(svc.list({ ...q, from: '2026-02-30' })).rejects.toMatchObject({
      code: 'AUDIT_DATE_INVALID',
    });
    await expect(
      svc.list({ ...q, from: '2026-12-12', to: '2026-12-11' }),
    ).rejects.toMatchObject({ code: 'AUDIT_RANGE_INVALID' });
  });
});
