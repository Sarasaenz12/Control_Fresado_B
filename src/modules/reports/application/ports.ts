import type { ReportArea } from '../domain/consolidated.js';

/** Una verificación vigente con todo lo que el consolidado necesita ya resuelto. */
export interface MilledPieces {
  at: Date;
  material: string;
  /** Tipo de trabajo del procedimiento. */
  procedure: string;
  /** Área **actual** de la orden: si Camila la corrigió, el reporte cuenta con la corrección. */
  area: ReportArea;
  pieces: number;
}

/** De dónde salen las piezas fresadas válidas (verificaciones vigentes, sin reprocesos). */
export abstract class MillingSource {
  /** Con `from <= at < to`. */
  abstract listValid(from: Date, to: Date): Promise<MilledPieces[]>;
}
