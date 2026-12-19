// Gráficas que Camila arma y guarda en «Mis gráficas». Solo usan lo que el servidor ya calcula
// (decidido por Sara el 19-dic-2026): piezas válidas del consolidado y discos disponibles de existencias.

export const CHART_METRICS = ['VALID_PIECES', 'AVAILABLE_DISCS'] as const;
export type ChartMetric = (typeof CHART_METRICS)[number];

export const CHART_TYPES = [
  'BAR',
  'HBAR',
  'LINE',
  'AREA',
  'PIE',
  'DONUT',
  'TABLE',
] as const;
export type ChartType = (typeof CHART_TYPES)[number];

/** Agrupaciones que tiene cada métrica: los discos disponibles son de ahora y no van por fecha. */
export const CHART_DIMENSIONS = {
  VALID_PIECES: ['DAY', 'WEEK', 'MONTH', 'AREA', 'MATERIAL', 'PROCEDURE'],
  AVAILABLE_DISCS: ['REFERENCE', 'MATERIAL'],
} as const satisfies Record<ChartMetric, readonly string[]>;

export type ChartDimension = (typeof CHART_DIMENSIONS)[ChartMetric][number];
export const ALL_CHART_DIMENSIONS = [
  ...new Set(Object.values(CHART_DIMENSIONS).flat()),
] as [ChartDimension, ...ChartDimension[]];

export const isValidCombination = (
  metric: ChartMetric,
  dimension: ChartDimension,
) => (CHART_DIMENSIONS[metric] as readonly string[]).includes(dimension);

export interface ChartDraft {
  name: string;
  metric: ChartMetric;
  dimension: ChartDimension;
  chartType: ChartType;
}

export interface SavedChart extends ChartDraft {
  id: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}
