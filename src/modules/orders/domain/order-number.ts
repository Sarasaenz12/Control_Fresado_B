const ORDER_NUMBER_DIGITS = 5;

/**
 * Número de orden con 5 dígitos y ceros a la izquierda (`26` → `00026`), o null si no es un número de 1 a 5 dígitos
 * o es cero. Así `26` y `00026` son la misma orden y el número único no se duplica por formato.
 */
export function normalizeOrderNumber(raw: string): string | null {
  const text = raw.trim();
  if (!/^\d{1,5}$/.test(text) || Number(text) === 0) return null;
  return text.padStart(ORDER_NUMBER_DIGITS, '0');
}
