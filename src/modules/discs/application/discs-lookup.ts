import type { DiscSeries } from '../domain/disc-number.js';

/** Lo que otros módulos pueden saber de un disco (verificación). */
export interface DiscSummary {
  id: string;
  series: DiscSeries | null;
  sequence: number | null;
  /** ¿Salió alguna vez a producción? (tiene al menos un periodo de uso, aunque ya lo devolvieran) */
  everDelivered: boolean;
}

/** API pública de lectura de discos para otros módulos. Quien la usa no toca las tablas. */
export abstract class DiscsLookup {
  abstract findSummary(id: string): Promise<DiscSummary | null>;
}
