const MINUTE_MS = 60_000;
const MAX_BACKOFF_MS = 60 * MINUTE_MS;

/**
 * Cuándo reintentar tras un fallo: 1, 2, 4, 8… minutos (duplica en cada intento) con tope de una hora. Nunca se
 * abandona una fila: Google puede tardar horas en volver y lo pendiente se completa solo.
 */
export function nextAttemptAt(now: Date, attempts: number): Date {
  const delay = Math.min(
    MINUTE_MS * 2 ** Math.max(0, attempts - 1),
    MAX_BACKOFF_MS,
  );
  return new Date(now.getTime() + delay);
}
