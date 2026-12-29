import { describeAnswers, type WorkAnswers } from './work-answers.js';

/** Un trabajo de una orden, tal como se escribe. */
export interface Work {
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
  /** Lo demás que se pregunta; null = nada. */
  answers: WorkAnswers | null;
}

/** Un trabajo como se escribe; lo demás es opcional. */
export interface WorkInput {
  workType: string;
  pieces: number;
  teeth?: string;
  color?: string;
  answers?: WorkAnswers | null;
}

/** El trabajo completo en una línea, para la bitácora: «Corona · 2 piezas · dientes 11,21 · color A1». */
export const describeWork = (w: Work): string =>
  [
    w.workType,
    `${w.pieces} ${w.pieces === 1 ? 'pieza' : 'piezas'}`,
    w.teeth && `dientes ${w.teeth}`,
    w.color && `color ${w.color}`,
    describeAnswers(w.answers),
  ]
    .filter(Boolean)
    .join(' · ');

const FIELDS: [string, (w: Work) => string | number | null][] = [
  ['trabajo', (w) => w.workType],
  ['piezas', (w) => w.pieces],
  ['dientes', (w) => w.teeth],
  ['color', (w) => w.color],
  ['detalles', (w) => describeAnswers(w.answers)],
];

/** Solo lo que cambió («color: A1 → A2»), para el técnico que ya lo está haciendo. Vacío = nada cambió. */
export const editSummary = (before: Work, after: Work): string =>
  FIELDS.filter(([, read]) => read(before) !== read(after))
    .map(
      ([label, read]) =>
        `${label}: ${read(before) ?? '—'} → ${read(after) ?? '—'}`,
    )
    .join(', ');
