import type { WorkAnswers } from '../../orders/index.js';
import type { ProductView } from '../../products/index.js';

/** Lo que falta para tener el caso: el modelo físico. Los STL nunca quedan pendientes, van con el pedido. */
export const PENDING_CASES = ['MODEL'] as const;
export type PendingCase = (typeof PENDING_CASES)[number];

const CASE_NOTES: Record<PendingCase, string> = {
  MODEL: 'Caso: envía el modelo físico.',
};

/** Para qué son los STL: VANTIA diseña con ellos, o ya traen el diseño listo para fresar. */
export const SCAN_USES = ['DESIGN', 'MILLING'] as const;
export type ScanUse = (typeof SCAN_USES)[number];

const SCAN_NOTES: Record<ScanUse, string> = {
  DESIGN: 'Los STL son para diseño.',
  MILLING: 'Los STL son para fresado.',
};

/** Cómo llega el caso, al final de las observaciones: ahí lo lee el laboratorio. */
export const withCaseNote = (
  observations: string | null,
  pending: PendingCase | null,
  scanUse: ScanUse | null = null,
): string | null =>
  [observations, pending && CASE_NOTES[pending], scanUse && SCAN_NOTES[scanUse]]
    .filter(Boolean)
    .join('\n') || null;

export interface NextStepsInput {
  works: { questions: ProductView['questions']; answers: WorkAnswers | null }[];
  pendingCase: PendingCase | null;
  /** Dirección de VANTIA; null = Camila todavía no la escribe. */
  address: string | null;
}

/** Lo que el cliente debe hacer o esperar después de enviar, como lo decía el formulario. Sale en la página y en el correo. */
export function nextSteps({
  works,
  pendingCase,
  address,
}: NextStepsInput): string[] {
  const has = (questions: ProductView['questions']) =>
    works.some((w) => w.questions === questions);
  const analog = (questions: ProductView['questions']) =>
    works.some(
      (w) => w.questions === questions && w.answers?.implantInfo === 'ANALOG',
    );
  const place = address ? `VANTIA: ${address}` : 'VANTIA';
  const steps: [boolean, string][] = [
    [pendingCase === 'MODEL', `Lleva o envía el modelo físico a ${place}.`],
    [
      analog('ABUTMENT'),
      'Para el abutment personalizado envía los modelos superior e inferior con análogos, el registro oclusal y el sticker de cada implante.',
    ],
    [
      analog('IMPLANT_PARTS'),
      'Para definir los aditamentos envía el montaje de los modelos articulados.',
    ],
    [has('IMPRESSION_MODELS'), `Haz llegar la impresión a ${place}.`],
    [
      has('MODEL_SCAN'),
      'Lleva o envía a VANTIA los modelos que vamos a escanear.',
    ],
    [
      has('PATIENT_SCAN'),
      'VANTIA se comunica contigo para coordinar el escaneo al paciente.',
    ],
    [
      has('COLOR_SERVICE'),
      'VANTIA se comunica contigo para coordinar la cita de la toma de color.',
    ],
    [
      has('ASSISTANCE'),
      'VANTIA se comunica contigo para coordinar la asistencia.',
    ],
    [
      works.some((w) => w.answers?.colorPending === 'CLIENT'),
      'VANTIA confirma el color contigo.',
    ],
    [
      works.some((w) => w.answers?.waitsForDesign),
      'VANTIA define en el diseño lo que dejaste por esperar y te envía el valor para que lo apruebes.',
    ],
  ];
  return steps.filter(([applies]) => applies).map(([, text]) => text);
}
