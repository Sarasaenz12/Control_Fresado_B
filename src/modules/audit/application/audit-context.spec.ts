import { AuditContext } from './audit-context.js';

describe('AuditContext', () => {
  it('has no actor outside a request (the system acts)', () => {
    expect(AuditContext.actorId()).toBeNull();
  });

  it('gives the actor to everything running inside, even after awaits', async () => {
    const seen = await AuditContext.run('camila', async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 1));
      return AuditContext.actorId();
    });
    expect(seen).toBe('camila');
    expect(AuditContext.actorId()).toBeNull();
  });

  it('keeps concurrent requests apart', async () => {
    const read = (id: string, ms: number) =>
      AuditContext.run(id, async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
        return AuditContext.actorId();
      });
    expect(await Promise.all([read('a', 10), read('b', 1)])).toEqual([
      'a',
      'b',
    ]);
  });
});
