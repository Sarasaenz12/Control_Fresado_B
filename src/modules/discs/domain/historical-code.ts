/**
 * Código histórico: la etiqueta antigua de un disco que no encaja en ninguna serie (`#191JG`, `122 PMMA`, `#053`…).
 * Se guarda aparte del número, no entra a ningún contador y es única. Se escribe siempre igual
 * (sin espacios sobrantes, en mayúscula) para que `#191jg` y `#191JG` no sean dos códigos.
 */
export function normalizeHistoricalCode(raw: string | null): string | null {
  const code = (raw ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  return code === '' ? null : code;
}
