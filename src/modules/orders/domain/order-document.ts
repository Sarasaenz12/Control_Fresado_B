import { normalizeOrderNumber } from './order-number.js';

/** Orden de trabajo (el PDF que genera el sistema de pedidos) y ticket de precios de la misma orden. */
export const DOCUMENT_KINDS = ['WORK_ORDER', 'PRICE_TICKET'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Por qué un PDF quedó sin asociar y espera la revisión de Camila. */
export const REVIEW_REASONS = [
  'NUMBER_NOT_FOUND',
  'NUMBER_AMBIGUOUS',
  'ORDER_NOT_FOUND',
  'ALREADY_LINKED',
  'PDF_INCOMPLETE',
  /** El PDF no trae texto legible (escaneado, foto, formato distinto): no se inventa nada. */
  'CONTENT_UNREADABLE',
  /** El número dentro del PDF no coincide con el del nombre del archivo. */
  'NUMBER_MISMATCH',
  /** El PDF es de otra clase que la indicada (una orden subida como ticket o al revés). */
  'KIND_MISMATCH',
] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

/**
 * Número de orden que trae el nombre del archivo: exactamente 5 dígitos con ceros (`00026`), solo, sin más dígitos
 * pegados. Sin número, con varios distintos o `00000` el nombre es ambiguo: no se adivina, queda para revisión.
 */
export function extractOrderNumber(
  fileName: string,
): { number: string } | { problem: 'NUMBER_NOT_FOUND' | 'NUMBER_AMBIGUOUS' } {
  const found = new Set(
    (fileName.match(/(?<!\d)\d{5}(?!\d)/g) ?? []).filter(
      (digits) => normalizeOrderNumber(digits) !== null,
    ),
  );
  if (found.size === 0) return { problem: 'NUMBER_NOT_FOUND' };
  if (found.size > 1) return { problem: 'NUMBER_AMBIGUOUS' };
  return { number: [...found][0] };
}

/** Un PDF terminado cierra con `%%EOF`; uno cortado a mitad de subida no. Se mira solo el final del archivo. */
export function isPdfComplete(bytes: Uint8Array): boolean {
  const tail = Buffer.from(
    bytes.subarray(Math.max(0, bytes.length - 1024)),
  ).toString('latin1');
  return tail.includes('%%EOF');
}
