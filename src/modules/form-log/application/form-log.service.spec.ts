import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import type { FormRowInput } from '../domain/form-row.js';
import { FormLogService } from './form-log.service.js';
import {
  InMemoryExportQueue,
  InMemoryExportSource,
  InMemoryFormLogWriter,
} from './testing/in-memory-form-log.js';

let clock = new Date('2026-12-12T15:00:00Z');

const input = (id: string, over: Partial<FormRowInput> = {}): FormRowInput => ({
  kind: 'VERIFICATION',
  id,
  at: new Date('2026-12-12T14:00:00Z'),
  discNumber: '#228',
  orderNumber: '00026',
  client: 'Dra. Demo',
  pieces: 2,
  workType: 'Corona',
  area: 'LAB',
  brand: 'Aidite',
  color: null,
  teeth: null,
  discType: 'HT',
  height: 18,
  reason: null,
  ...over,
});

const setup = (
  inputs: FormRowInput[],
  fromDay: string | null = '2026-12-01',
) => {
  const source = new InMemoryExportSource(inputs);
  const queue = new InMemoryExportQueue();
  const writer = new InMemoryFormLogWriter();
  clock = new Date('2026-12-12T15:00:00Z');
  const service = new FormLogService(
    source,
    queue,
    writer,
    'America/Bogota',
    fromDay,
    () => clock,
  );
  return { service, source, queue, writer };
};

describe('FormLogService.run', () => {
  it('writes each verified milling once, keyed by its id', async () => {
    const { service, writer } = setup([input('v1'), input('v2')]);
    expect(await service.run()).toEqual({
      enqueued: 2,
      sent: 2,
      failed: 0,
      unresolved: 0,
    });
    expect([...writer.sheet.keys()].sort((a, b) => a.localeCompare(b))).toEqual(
      ['VERIFICATION:v1', 'VERIFICATION:v2'],
    );
    expect(writer.sheet.get('VERIFICATION:v1')?.slice(2, 6)).toEqual([
      '#228',
      '00026',
      'Dra. Demo',
      '2',
    ]);
  });

  it('is idempotent: running again adds nothing', async () => {
    const { service, writer } = setup([input('v1')]);
    await service.run();
    expect(await service.run()).toEqual({
      enqueued: 0,
      sent: 0,
      failed: 0,
      unresolved: 0,
    });
    expect(writer.sheet.size).toBe(1);
    expect(writer.calls).toBe(1);
  });

  it('picks up a milling verified after the first run', async () => {
    const { service, source, writer } = setup([input('v1')]);
    await service.run();
    source.inputs.push(input('v2', { kind: 'REPROCESS', reason: 'Fractura' }));
    expect(await service.run()).toMatchObject({ enqueued: 1, sent: 1 });
    expect(writer.sheet.get('REPROCESS:v2')?.[6]).toBe('Reproceso: Fractura');
  });

  it('ignores what happened before the start day', async () => {
    const { service, writer } = setup([
      input('old', { at: new Date('2026-11-30T14:00:00Z') }),
      input('new'),
    ]);
    await service.run();
    expect([...writer.sheet.keys()]).toEqual(['VERIFICATION:new']);
  });

  it('is not configured without the start day, and nothing is queued', async () => {
    const { service, queue } = setup([input('v1')], null);
    await expect(service.run()).rejects.toMatchObject({
      code: 'FORM_LOG_NOT_CONFIGURED',
    });
    await expect(service.run()).rejects.toBeInstanceOf(BusinessRuleViolation);
    expect(queue.entries.size).toBe(0);
  });

  it('reports the unresolved ones without blocking the rest', async () => {
    const { service, source } = setup([input('v1')]);
    source.unresolved = 1;
    expect(await service.run()).toMatchObject({ sent: 1, unresolved: 1 });
  });
});

describe('FormLogService — Google falla', () => {
  it('a Google failure does not throw: the row stays pending and backs off', async () => {
    const { service, queue, writer } = setup([input('v1')]);
    writer.failing = true;
    expect(await service.run()).toEqual({
      enqueued: 1,
      sent: 0,
      failed: 1,
      unresolved: 0,
    });
    const entry = queue.entries.get('VERIFICATION:v1')!;
    expect(entry).toMatchObject({
      attempts: 1,
      sentAt: null,
      lastError: 'SHEET_UNAVAILABLE',
    });
    expect(entry.nextAttemptAt.getTime() - clock.getTime()).toBe(60_000); // 1 minuto
    expect(await service.status()).toMatchObject({
      pending: 1,
      sent: 0,
      lastError: 'SHEET_UNAVAILABLE',
    });
  });

  it('does not retry before the wait is over, then completes by itself once Google is back', async () => {
    const { service, writer } = setup([input('v1')]);
    writer.failing = true;
    await service.run();
    expect(await service.run()).toMatchObject({ sent: 0, failed: 0 }); // aún no toca
    expect(writer.calls).toBe(1);

    writer.failing = false;
    clock = new Date(clock.getTime() + 61_000);
    expect(await service.run()).toMatchObject({ sent: 1, failed: 0 });
    expect(await service.status()).toMatchObject({ pending: 0, sent: 1 });
  });

  it('the wait doubles with every failed attempt', async () => {
    const { service, queue, writer } = setup([input('v1')]);
    writer.failing = true;
    await service.run();
    clock = new Date(clock.getTime() + 61_000);
    await service.run();
    const entry = queue.entries.get('VERIFICATION:v1')!;
    expect(entry.attempts).toBe(2);
    expect(entry.nextAttemptAt.getTime() - clock.getTime()).toBe(120_000);
  });

  it('a lost response never duplicates: the retry finds the key already in the sheet', async () => {
    const { service, writer } = setup([input('v1')]);
    writer.loseResponseOnce = true;
    await service.run(); // Google escribió, pero la respuesta se perdió
    clock = new Date(clock.getTime() + 61_000);
    await service.run();
    expect(writer.sheet.size).toBe(1);
    expect(await service.status()).toMatchObject({ pending: 0, sent: 1 });
  });
});
