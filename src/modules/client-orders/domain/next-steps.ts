import type { WorkAnswers } from '../../orders/index.js';
import type { ProductView } from '../../products/index.js';

/** Lo que falta para tener el caso: el modelo físico, o los STL que no subió con el pedido. */
export const PENDING_CASES = ['MODEL', 'SCANS'] as const;
export type PendingCase = (typeof PENDING_CASES)[number];

const CASE_NOTES: Record<PendingCase, string> = {
  MODEL: 'Caso: envía el modelo físico.',
  SCANS: 'Caso: envía los archivos STL después.',
};

/** Cómo llega el caso, al final de las observaciones: ahí lo lee el laboratorio. */
export const withCaseNote = (
  observations: string | null,
  pending: PendingCase | null,
): string | null =>
  [observations, pending && CASE_NOTES[pending]].filter(Boolean).join('\n') ||
  null;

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
  const place = address ? `VANTIA: ${address}` : 'VANTIA';
  const steps: [boolean, string][] = [
    [pendingCase === 'MODEL', `Lleva o envía el modelo físico a ${place}.`],
    [
      pendingCase === 'SCANS',
      'Sube tus archivos STL cuando los tengas: en «Mis pedidos», dentro de esta orden.',
    ],
    [
      has('ABUTMENT'),
      'Para el abutment personalizado lleva a VANTIA el modelo superior, el modelo inferior, el registro de mordida y la información de los implantes.',
    ],
    [
      has('MODEL_SCAN'),
      'Lleva o envía a VANTIA los modelos que vamos a escanear.',
    ],
    [
      has('PATIENT_SCAN'),
      'VANTIA se comunica contigo para coordinar el escaneo al paciente.',
    ],
    [
      works.some((w) => w.answers?.colorPending === 'CLIENT'),
      'VANTIA confirma el color contigo.',
    ],
  ];
  return steps.filter(([applies]) => applies).map(([, text]) => text);
}
