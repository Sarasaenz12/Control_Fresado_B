import { Conflict } from '../../../../common/errors/domain-error.js';
import type { DiscRecord } from '../../domain/disc.js';
import type { DiscSeries } from '../../domain/disc-number.js';
import {
  DiscRepository,
  type DeliveryInput,
  type DiscFilter,
} from '../disc-repository.js';

/** Repositorio en memoria para las pruebas: lo único que se simula es la base de datos. */
export class InMemoryDiscs extends DiscRepository {
  /** Periodos de uso abiertos por las entregas. */
  readonly uses: (DeliveryInput & { id: number })[] = [];

  constructor(private readonly rows: DiscRecord[] = []) {
    super();
  }

  list(filter: DiscFilter) {
    return Promise.resolve(
      this.rows
        .filter(
          (d) =>
            (!filter.status || d.status === filter.status) &&
            (!filter.referenceId || d.referenceId === filter.referenceId) &&
            (!filter.unnumbered || d.series === null),
        )
        .map((d) => ({ ...d })),
    );
  }

  findById(id: string) {
    const row = this.rows.find((d) => d.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  highestSequence(series: DiscSeries) {
    const used = this.rows
      .filter((d) => d.series === series)
      .map((d) => d.sequence!);
    return Promise.resolve(used.length ? Math.max(...used) : null);
  }

  assignNumber(id: string, series: DiscSeries, sequence: number) {
    const row = this.rows.find((d) => d.id === id)!;
    if (row.series !== null) {
      return Promise.reject(
        new Conflict('El disco ya tiene número.', 'DISC_ALREADY_NUMBERED'),
      );
    }
    if (this.rows.some((d) => d.series === series && d.sequence === sequence)) {
      return Promise.reject(
        new Conflict('Ese número ya está en uso.', 'NUMBER_TAKEN'),
      );
    }
    row.series = series;
    row.sequence = sequence;
    return Promise.resolve({ ...row });
  }

  setHistoricalCode(id: string, code: string | null) {
    const row = this.rows.find((d) => d.id === id)!;
    if (
      code !== null &&
      this.rows.some((d) => d.id !== id && d.historicalCode === code)
    ) {
      return Promise.reject(
        new Conflict(
          'Ese código histórico ya es de otro disco.',
          'HISTORICAL_CODE_TAKEN',
        ),
      );
    }
    row.historicalCode = code;
    return Promise.resolve({ ...row });
  }

  deliver(input: DeliveryInput) {
    const row = this.rows.find((d) => d.id === input.discId)!;
    if (row.status !== 'AVAILABLE' || row.series === null) {
      return Promise.reject(
        new Conflict('El disco ya no está disponible.', 'DISC_NOT_AVAILABLE'),
      );
    }
    row.status = 'IN_USE';
    this.uses.push({ ...input, id: this.uses.length + 1 });
    return Promise.resolve({ ...row });
  }
}
