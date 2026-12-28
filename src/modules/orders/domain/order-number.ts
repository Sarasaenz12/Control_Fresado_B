/** Las órdenes antiguas (sin letra) se guardan con 5 dígitos: `00026`. */
const LEGACY_DIGITS = 5;
/** Las órdenes con letra se escriben como el Apps Script de pedidos: al menos 3 dígitos (`D001`, `D1000`). */
const LETTERED_MIN_DIGITS = 3;
/** Tope de dígitos con letra: más de esto no es un número de orden, es otra cosa. */
const LETTERED_MAX_DIGITS = 6;

/**
 * Prefijo opcional «N°», «Nº», «No.» o «#» que la gente escribe delante del número. Después: una letra opcional del
 * tipo de cliente (D doctor, T técnico-cliente), un guion o espacios opcionales y los dígitos.
 */
const ORDER_NUMBER = /^(?:(?:n\s*[°º]|no\.?|#)\s*)?(?:([dt])[\s-]*)?(\d+)$/i;

/**
 * Número de orden canónico, o null si no se reconoce. Así un mismo número escrito de varias formas es una sola orden
 * y el número único no se duplica por formato:
 * - sin letra (órdenes antiguas y las creadas a mano): de 1 a 5 dígitos, rellenado a 5 (`26` → `00026`);
 * - con letra del tipo de cliente: hasta 6 dígitos, en mayúscula y rellenado a 3 (`d-1`, `N° D 0001` → `D001`).
 * El cero no es un número de orden. `D001` y `00001` son órdenes distintas.
 */
export function normalizeOrderNumber(raw: string): string | null {
  const match = ORDER_NUMBER.exec(raw.trim());
  if (!match) return null;
  const [, letter, digits] = match;
  const value = Number(digits);
  if (value === 0) return null;
  if (letter === undefined) {
    return digits.length <= LEGACY_DIGITS
      ? digits.padStart(LEGACY_DIGITS, '0')
      : null;
  }
  // Los ceros de relleno no cuentan: `D0001` es `D001`.
  const significant = String(value);
  if (significant.length > LETTERED_MAX_DIGITS) return null;
  return letter.toUpperCase() + significant.padStart(LETTERED_MIN_DIGITS, '0');
}

/** La letra de los números de cada tipo de cliente. */
export const letterOf = (type: 'DOCTOR' | 'DENTAL_TECHNICIAN') =>
  type === 'DOCTOR' ? 'D' : 'T';

/** El que sigue al último de esa letra (0 = ninguno): `D001`, `D1000`. */
export const nextOrderNumber = (letter: 'D' | 'T', last: number) =>
  letter + String(last + 1).padStart(LETTERED_MIN_DIGITS, '0');

/** Tipo de cliente que dice la letra de un número ya normalizado; null si no lleva letra. */
export function clientTypeOf(
  normalized: string,
): 'DOCTOR' | 'DENTAL_TECHNICIAN' | null {
  if (normalized.startsWith('D')) return 'DOCTOR';
  return normalized.startsWith('T') ? 'DENTAL_TECHNICIAN' : null;
}

/** Si un número ya normalizado lleva la letra del tipo de cliente (los que asigna el Apps Script de pedidos). */
export function hasClientLetter(normalized: string): boolean {
  return /^[DT]/.test(normalized);
}
