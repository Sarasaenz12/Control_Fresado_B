import { AuditContext } from '../application/audit-context.js';
import { writeAudit, type AuditDb } from './write-audit.js';

const fakeDb = () => {
  const created: Record<string, unknown>[] = [];
  const db = {
    auditEntry: {
      create: ({ data }: { data: Record<string, unknown> }) => {
        created.push(data);
        return Promise.resolve(data);
      },
    },
  } as unknown as AuditDb;
  return { db, created };
};

describe('writeAudit', () => {
  it('takes the actor from the current request', async () => {
    const { db, created } = fakeDb();
    await AuditContext.run('camila', () =>
      writeAudit(db, {
        action: 'DISC_DELIVERED',
        entity: 'Disc',
        entityId: 'd1',
        before: { status: 'AVAILABLE' },
        after: { status: 'IN_USE' },
      }),
    );
    expect(created).toEqual([
      {
        actorId: 'camila',
        action: 'DISC_DELIVERED',
        entity: 'Disc',
        entityId: 'd1',
        before: { status: 'AVAILABLE' },
        after: { status: 'IN_USE' },
        reason: null,
      },
    ]);
  });

  it('records the system (null actor) outside a request, and an explicit actor wins', async () => {
    const { db, created } = fakeDb();
    await writeAudit(db, {
      action: 'ORDER_CREATED',
      entity: 'Order',
      entityId: 'o1',
    });
    await AuditContext.run('camila', () =>
      writeAudit(db, {
        action: 'ORDER_CREATED',
        entity: 'Order',
        entityId: 'o2',
        actorId: 'edgar',
      }),
    );
    expect(created.map((c) => c.actorId)).toEqual([null, 'edgar']);
  });

  it('writes absent before/after as nothing, and keeps the reason', async () => {
    const { db, created } = fakeDb();
    await writeAudit(db, {
      action: 'DISC_NUMBER_CORRECTED',
      entity: 'Disc',
      entityId: 'd1',
      reason: 'Se digitó mal',
    });
    expect(created[0]).toMatchObject({
      before: undefined,
      after: undefined,
      reason: 'Se digitó mal',
    });
  });
});
