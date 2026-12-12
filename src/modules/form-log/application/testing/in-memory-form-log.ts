import { UpstreamUnavailable } from '../../../../common/errors/domain-error.js';
import type { FormRowInput } from '../../domain/form-row.js';
import {
  ExportQueue,
  ExportSource,
  FormLogWriter,
  type NewQueuedRow,
  type QueueStatus,
  type QueuedRow,
} from '../ports.js';

export class InMemoryExportSource extends ExportSource {
  constructor(
    public inputs: FormRowInput[] = [],
    public unresolved = 0,
  ) {
    super();
  }
  listSince(from: Date, skipKeys: Set<string>) {
    const rows = this.inputs.filter(
      (i) => i.at >= from && !skipKeys.has(`${i.kind}:${i.id}`),
    );
    return Promise.resolve({ rows, unresolved: this.unresolved });
  }
}

interface Entry extends QueuedRow {
  sentAt: Date | null;
  nextAttemptAt: Date;
  lastError: string | null;
}

export class InMemoryExportQueue extends ExportQueue {
  readonly entries = new Map<string, Entry>();

  knownKeys(since: Date) {
    return Promise.resolve(
      new Set(
        [...this.entries.values()]
          .filter((e) => e.sourceAt >= since)
          .map((e) => e.key),
      ),
    );
  }
  enqueue(rows: NewQueuedRow[], now: Date) {
    let added = 0;
    for (const row of rows) {
      if (this.entries.has(row.key)) continue;
      this.entries.set(row.key, {
        ...row,
        attempts: 0,
        sentAt: null,
        nextAttemptAt: now,
        lastError: null,
      });
      added += 1;
    }
    return Promise.resolve(added);
  }
  due(now: Date, limit: number) {
    return Promise.resolve(
      [...this.entries.values()]
        .filter((e) => e.sentAt === null && e.nextAttemptAt <= now)
        .sort((a, b) => a.sourceAt.getTime() - b.sourceAt.getTime())
        .slice(0, limit),
    );
  }
  markSent(keys: string[], now: Date) {
    for (const key of keys) this.entries.get(key)!.sentAt = now;
    return Promise.resolve();
  }
  markFailed(failures: { key: string; nextAttemptAt: Date }[], error: string) {
    for (const f of failures) {
      const e = this.entries.get(f.key)!;
      e.attempts += 1;
      e.nextAttemptAt = f.nextAttemptAt;
      e.lastError = error;
    }
    return Promise.resolve();
  }
  status(): Promise<QueueStatus> {
    const all = [...this.entries.values()];
    const pending = all.filter((e) => e.sentAt === null);
    return Promise.resolve({
      pending: pending.length,
      sent: all.length - pending.length,
      oldestPendingAt: pending.length
        ? new Date(Math.min(...pending.map((e) => e.sourceAt.getTime())))
        : null,
      lastError: pending.find((e) => e.lastError)?.lastError ?? null,
    });
  }
}

/** Hoja en memoria: guarda las filas por clave y puede simular que Google falla o que la respuesta se pierde. */
export class InMemoryFormLogWriter extends FormLogWriter {
  readonly sheet = new Map<string, string[]>();
  calls = 0;
  failing = false;
  /** Simula que Google escribió pero la respuesta se perdió. */
  loseResponseOnce = false;

  appendMissing(rows: { key: string; cells: string[] }[]) {
    this.calls += 1;
    if (this.failing)
      return Promise.reject(
        new UpstreamUnavailable('Google no responde.', 'SHEET_UNAVAILABLE'),
      );
    for (const row of rows)
      if (!this.sheet.has(row.key)) this.sheet.set(row.key, row.cells);
    if (this.loseResponseOnce) {
      this.loseResponseOnce = false;
      return Promise.reject(
        new UpstreamUnavailable('Se perdió la respuesta.', 'SHEET_UNAVAILABLE'),
      );
    }
    return Promise.resolve();
  }
}
