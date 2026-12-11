import type { DiscRecord, DiscStatus } from '../domain/disc.js';
import type { DiscSeries } from '../domain/disc-number.js';

export interface DiscFilter {
  status?: DiscStatus;
  referenceId?: string;
  /** Solo los discos que aún no tienen número. */
  unnumbered?: boolean;
}

/** Puerto de persistencia de discos (Prisma en producción, memoria en las pruebas). */
export abstract class DiscRepository {
  abstract list(filter: DiscFilter): Promise<DiscRecord[]>;
  abstract findById(id: string): Promise<DiscRecord | null>;
  /** Mayor secuencia usada en la serie (de cualquier disco, retirados incluidos), o null si no hay. */
  abstract highestSequence(series: DiscSeries): Promise<number | null>;
  /**
   * Asigna el número solo si el disco aún no tiene uno. La base garantiza la unicidad por (serie, secuencia):
   * dos asignaciones simultáneas del mismo número no pasan las dos.
   * Lanza `Conflict`: `NUMBER_TAKEN` si el número ya es de otro disco, `DISC_ALREADY_NUMBERED` si este ya tenía uno.
   */
  abstract assignNumber(
    id: string,
    series: DiscSeries,
    sequence: number,
  ): Promise<DiscRecord>;
  /**
   * Guarda (o quita, con null) el código histórico, ya normalizado.
   * Lanza `Conflict` (`HISTORICAL_CODE_TAKEN`) si otro disco ya lo tiene.
   */
  abstract setHistoricalCode(
    id: string,
    code: string | null,
  ): Promise<DiscRecord>;
}
