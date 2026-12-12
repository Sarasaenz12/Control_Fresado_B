import type { ExportKind, FormRowInput } from '../domain/form-row.js';

/** Lo que el módulo necesita saber de los fresados verificados (se alimenta de las APIs públicas de los demás). */
export abstract class ExportSource {
  /**
   * Fresados verificados y reprocesos desde `from`, menos los de `skipKeys` (ya en la cola), con todo lo que lleva
   * su fila. `unresolved` cuenta los que no se pudieron armar (falta un dato): se reintentan en la próxima corrida.
   */
  abstract listSince(
    from: Date,
    skipKeys: Set<string>,
  ): Promise<{ rows: FormRowInput[]; unresolved: number }>;
}

export interface NewQueuedRow {
  key: string;
  kind: ExportKind;
  cells: string[];
  /** Cuándo ocurrió el fresado (no cuándo se encoló). */
  sourceAt: Date;
}

export interface QueuedRow extends NewQueuedRow {
  attempts: number;
}

export interface QueueStatus {
  pending: number;
  sent: number;
  oldestPendingAt: Date | null;
  /** Último error de un intento fallido de lo que sigue pendiente; nulo si nada falla. */
  lastError: string | null;
}

/** Cola persistente de filas por escribir (Prisma en producción, memoria en las pruebas). */
export abstract class ExportQueue {
  /** Claves ya encoladas (enviadas o no) de fresados desde `since`. */
  abstract knownKeys(since: Date): Promise<Set<string>>;
  /** Idempotente por clave: una ya encolada se ignora. Devuelve cuántas eran nuevas. */
  abstract enqueue(rows: NewQueuedRow[], now: Date): Promise<number>;
  /** Pendientes cuyo próximo intento ya llegó, las más antiguas primero. */
  abstract due(now: Date, limit: number): Promise<QueuedRow[]>;
  abstract markSent(keys: string[], now: Date): Promise<void>;
  /** Suma un intento a cada fila, guarda el error y fija cuándo reintentar. */
  abstract markFailed(
    failures: { key: string; nextAttemptAt: Date }[],
    error: string,
  ): Promise<void>;
  abstract status(): Promise<QueueStatus>;
}

/** Escribe filas en la hoja del formulario. */
export abstract class FormLogWriter {
  /**
   * Agrega las filas cuya clave **no esté ya en la hoja** (así reintentar nunca duplica, aunque el intento
   * anterior haya llegado a Google y la respuesta se perdiera). Lanza `UpstreamUnavailable` si Google falla.
   */
  abstract appendMissing(
    rows: { key: string; cells: string[] }[],
  ): Promise<void>;
}
