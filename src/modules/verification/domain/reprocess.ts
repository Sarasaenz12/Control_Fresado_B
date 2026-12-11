const MIN = 3;
const MAX = 200;

/** El motivo del reproceso es obligatorio: sin él no hay trazabilidad. Devuelve el texto limpio o null si no vale. */
export function normalizeReprocessReason(raw: string): string | null {
  const reason = raw.replace(/\s+/g, ' ').trim();
  return reason.length >= MIN && reason.length <= MAX ? reason : null;
}
