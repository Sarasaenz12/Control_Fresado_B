import type { ChartDraft, SavedChart } from '../domain/chart.js';

/** Dónde se guardan las gráficas (Prisma en producción, memoria en las pruebas). */
export abstract class ChartRepository {
  /** Las de esa persona, la editada más recientemente primero. */
  abstract listByOwner(ownerId: string): Promise<SavedChart[]>;
  /** Nula si no existe **o es de otra persona**. */
  abstract findOwned(ownerId: string, id: string): Promise<SavedChart | null>;
  abstract create(
    ownerId: string,
    draft: ChartDraft,
    now: Date,
  ): Promise<SavedChart>;
  abstract update(
    id: string,
    draft: ChartDraft,
    now: Date,
  ): Promise<SavedChart>;
  abstract delete(id: string): Promise<void>;
}
