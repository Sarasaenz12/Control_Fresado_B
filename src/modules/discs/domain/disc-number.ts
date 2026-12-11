/**
 * Series de numeración de discos (decisión de Sara, 11-dic-2026): cada serie tiene su propio consecutivo.
 * - NUMERIC: zirconio, número entero (`#228`).
 * - PM: PMMA (`PM10`).
 * - J: discos de la clínica, de cualquier material (`J01`).
 * Camila elige la serie al asignar; el sistema sugiere el siguiente de esa serie.
 */
export const DISC_SERIES = ['NUMERIC', 'PM', 'J'] as const;
export type DiscSeries = (typeof DISC_SERIES)[number];

/** Primer número de cada serie nueva: sigue los datos reales (zirconio llega a #227; PMMA a PM09; J empieza en 1). */
const FIRST_SEQUENCE: Record<DiscSeries, number> = {
  NUMERIC: 228,
  PM: 10,
  J: 1,
};

export const firstSequenceOf = (series: DiscSeries) => FIRST_SEQUENCE[series];

/** Cómo se muestra el número: `#228`, `PM10`, `J01`. */
export function formatDiscNumber(series: DiscSeries, sequence: number) {
  if (series === 'NUMERIC') return `#${sequence}`;
  return `${series}${String(sequence).padStart(2, '0')}`;
}

/**
 * Siguiente número sugerido de una serie: el mayor usado + 1, sin bajar nunca del primero de la serie.
 * «Usado» incluye retirados (y, más adelante, los números quemados): un número no se reutiliza jamás.
 */
export function nextSequence(series: DiscSeries, highestUsed: number | null) {
  const first = FIRST_SEQUENCE[series];
  return highestUsed === null ? first : Math.max(first, highestUsed + 1);
}
