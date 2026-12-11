import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('live responde ok', () => {
    const c = new HealthController({} as never);
    expect(c.live()).toEqual({ status: 'ok' });
  });

  it('ready responde ok cuando la base contesta', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const c = new HealthController(prisma as never);
    await expect(c.ready()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('ready falla con 503 cuando la base no contesta', async () => {
    const prisma = { $queryRaw: vi.fn().mockRejectedValue(new Error('down')) };
    const c = new HealthController(prisma as never);
    await expect(c.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
