/** Un trabajo de una orden, tal como se escribe. */
export interface Work {
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
}

/** Un trabajo como se escribe; dientes y color son opcionales. */
export interface WorkInput {
  workType: string;
  pieces: number;
  teeth?: string;
  color?: string;
}

/** El trabajo completo en una línea, para la bitácora: «Corona · 2 piezas · dientes 11,21 · color A1». */
export const describeWork = (w: Work): string =>
  [
    w.workType,
    `${w.pieces} ${w.pieces === 1 ? 'pieza' : 'piezas'}`,
    w.teeth && `dientes ${w.teeth}`,
    w.color && `color ${w.color}`,
  ]
    .filter(Boolean)
    .join(' · ');

const FIELDS: [keyof Work, string][] = [
  ['workType', 'trabajo'],
  ['pieces', 'piezas'],
  ['teeth', 'dientes'],
  ['color', 'color'],
];

/** Solo lo que cambió («color: A1 → A2»), para el técnico que ya lo está haciendo. Vacío = nada cambió. */
export const editSummary = (before: Work, after: Work): string =>
  FIELDS.filter(([field]) => before[field] !== after[field])
    .map(
      ([field, label]) =>
        `${label}: ${before[field] ?? '—'} → ${after[field] ?? '—'}`,
    )
    .join(', ');
