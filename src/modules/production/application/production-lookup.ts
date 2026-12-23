import type { ProductionState } from '../domain/production.js';

export interface WorkProgress {
  state: ProductionState;
  /** Desde cuándo está en ese estado. */
  since: Date;
}

/** API pública de lectura de producción para otros módulos. */
export abstract class ProductionLookup {
  /** Estado de cada procedimiento que se ha movido; el que no aparece sigue en Recibida. */
  abstract progress(): Promise<Map<string, WorkProgress>>;
}
