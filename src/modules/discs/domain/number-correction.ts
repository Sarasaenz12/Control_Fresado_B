/** Largo mínimo del motivo de una corrección: que no sea un «x» para salir del paso. */
export const MIN_REASON_LENGTH = 3;

/** Motivo limpio (sin espacios de más) o null si falta o es demasiado corto. */
export function normalizeReason(raw: string | null): string | null {
  const reason = (raw ?? '').trim().replace(/\s+/g, ' ');
  return reason.length >= MIN_REASON_LENGTH ? reason : null;
}
