import type { DiscSeries } from './disc-number.js';

export const DISC_STATUSES = [
  'AVAILABLE',
  'IN_USE',
  'RETIRED',
  'DELETED',
] as const;
export type DiscStatus = (typeof DISC_STATUSES)[number];

/** Un disco físico. El número (serie + secuencia) es nulo hasta que Camila lo asigna. */
export interface DiscRecord {
  id: string;
  referenceId: string;
  /** Nombre corto de la referencia (`98×18 A2`), para mostrar. */
  referenceName: string;
  status: DiscStatus;
  series: DiscSeries | null;
  sequence: number | null;
  /** Etiqueta antigua fuera de las series (`#191JG`); opcional y única. */
  historicalCode: string | null;
}
