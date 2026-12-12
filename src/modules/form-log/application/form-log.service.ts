import {
  BusinessRuleViolation,
  UpstreamUnavailable,
} from '../../../common/errors/domain-error.js';
import { dayRange } from '../../../common/time/day-range.js';
import { buildFormRow } from '../domain/form-row.js';
import { nextAttemptAt } from '../domain/retry.js';
import {
  ExportQueue,
  ExportSource,
  FormLogWriter,
  type QueueStatus,
} from './ports.js';

export interface RunSummary {
  /** Filas nuevas que entraron a la cola en esta corrida. */
  enqueued: number;
  /** Filas que se escribieron en la hoja. */
  sent: number;
  /** Filas cuyo intento falló (Google no respondió): quedan pendientes con su próximo intento. */
  failed: number;
  /** Fresados que no se pudieron armar (falta un dato): se reintentan en la próxima corrida. */
  unresolved: number;
}

const BATCH_SIZE = 200;

/**
 * Salida de los fresados verificados a la hoja «Control de discos» (el formulario que Camila llenaba a mano).
 * Funciona con una **cola persistente**: cada fresado verificado se encola una sola vez (por clave) y se envía por
 * lotes con reintentos. Un fallo de Google **nunca** afecta la operación de la app (la verificación ya quedó
 * guardada): la fila solo espera y se reintenta con espera creciente. Es idempotente en dos capas: la cola ignora
 * claves repetidas y el escritor no agrega una clave que ya esté en la hoja.
 */
export class FormLogService {
  constructor(
    private readonly source: ExportSource,
    private readonly queue: ExportQueue,
    private readonly writer: FormLogWriter,
    private readonly timeZone: string,
    /** Primer día (`AAAA-MM-DD`, hora del laboratorio) desde el que se escribe; null = sin configurar. */
    private readonly fromDay: string | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Encola lo nuevo y envía lo pendiente. Se puede llamar las veces que se quiera. */
  async run(): Promise<RunSummary> {
    if (this.fromDay === null) {
      throw new BusinessRuleViolation(
        'Falta la fecha de inicio de la salida a la hoja (FORM_LOG_FROM).',
        'FORM_LOG_NOT_CONFIGURED',
      );
    }
    const { enqueued, unresolved } = await this.collect(this.fromDay);
    const { sent, failed } = await this.send();
    return { enqueued, sent, failed, unresolved };
  }

  status(): Promise<QueueStatus> {
    return this.queue.status();
  }

  private async collect(fromDay: string) {
    const from = dayRange(fromDay, this.timeZone).from;
    const known = await this.queue.knownKeys(from);
    const { rows, unresolved } = await this.source.listSince(from, known);
    const built = rows.map((input) => ({
      ...buildFormRow(input, this.timeZone),
      kind: input.kind,
      sourceAt: input.at,
    }));
    const enqueued = await this.queue.enqueue(built, this.now());
    return { enqueued, unresolved };
  }

  private async send() {
    let sent = 0;
    let failed = 0;
    // Por lotes: si Google falla en uno, los demás esperan al siguiente intento (no se martilla).
    for (;;) {
      const now = this.now();
      const batch = await this.queue.due(now, BATCH_SIZE);
      if (batch.length === 0) break;
      try {
        await this.writer.appendMissing(
          batch.map(({ key, cells }) => ({ key, cells })),
        );
      } catch (error) {
        // Solo la indisponibilidad de Google se reintenta; una configuración que falta o un bug suben tal cual.
        if (!(error instanceof UpstreamUnavailable)) throw error;
        await this.queue.markFailed(
          batch.map((row) => ({
            key: row.key,
            nextAttemptAt: nextAttemptAt(now, row.attempts + 1),
          })),
          error.code,
        );
        failed += batch.length;
        break;
      }
      await this.queue.markSent(
        batch.map((row) => row.key),
        this.now(),
      );
      sent += batch.length;
    }
    return { sent, failed };
  }
}
