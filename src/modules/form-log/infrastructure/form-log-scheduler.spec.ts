import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import type { FormLogService } from '../application/form-log.service.js';
import { FormLogScheduler } from './form-log-scheduler.js';

const serviceWith = (run: () => Promise<unknown>) =>
  ({ run }) as unknown as FormLogService;

describe('FormLogScheduler.tick', () => {
  it('never throws: a configuration problem is swallowed so the app keeps working', async () => {
    const scheduler = new FormLogScheduler(
      serviceWith(() =>
        Promise.reject(
          new BusinessRuleViolation(
            'Falta configurar.',
            'FORM_LOG_NOT_CONFIGURED',
          ),
        ),
      ),
      60,
      true,
    );
    await expect(scheduler.tick()).resolves.toBeUndefined();
  });

  it('does not overlap with a pass still running', async () => {
    let release: () => void = () => undefined;
    const run = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ failed: 0 });
          }),
      )
      .mockResolvedValue({ failed: 0 });
    const scheduler = new FormLogScheduler(serviceWith(run), 60, true);
    const first = scheduler.tick();
    await scheduler.tick(); // se ignora: la anterior sigue
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await first;
    await scheduler.tick();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not start the timer when disabled or with interval 0', () => {
    vi.useFakeTimers();
    const run = vi.fn(() => Promise.resolve({ failed: 0 }));
    for (const [seconds, enabled] of [
      [60, false],
      [0, true],
    ] as const) {
      const scheduler = new FormLogScheduler(
        serviceWith(run),
        seconds,
        enabled,
      );
      scheduler.onModuleInit();
      vi.advanceTimersByTime(3_600_000);
      scheduler.onModuleDestroy();
    }
    vi.useRealTimers();
    expect(run).not.toHaveBeenCalled();
  });

  it('runs on the interval when enabled, and stops on destroy', async () => {
    vi.useFakeTimers();
    const run = vi.fn(() => Promise.resolve({ failed: 0 }));
    const scheduler = new FormLogScheduler(serviceWith(run), 60, true);
    scheduler.onModuleInit();
    await vi.advanceTimersByTimeAsync(120_000);
    scheduler.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(120_000);
    vi.useRealTimers();
    expect(run).toHaveBeenCalledTimes(2);
  });
});
