import { normalizeReason } from './reason.js';

/** El motivo del reproceso es obligatorio: sin él no hay trazabilidad. Devuelve el texto limpio o null si no vale. */
export const normalizeReprocessReason = normalizeReason;
