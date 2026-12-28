import type { ProductionState } from '../../production/index.js';

const ORDER: ProductionState[] = [
  'RECEIVED',
  'IN_PRODUCTION',
  'READY',
  'DELIVERED',
];

/**
 * En qué va la orden completa: tanto como su trabajo más atrasado, salvo que con uno solo empezado ya está en
 * producción. `null` = no queda ningún trabajo por hacer (todos rechazados).
 */
export function orderProgress(
  works: ProductionState[],
): ProductionState | null {
  if (works.length === 0) return null;
  const steps = works.map((state) => ORDER.indexOf(state));
  const slowest = ORDER[Math.min(...steps)];
  return slowest === 'RECEIVED' && Math.max(...steps) > 0
    ? 'IN_PRODUCTION'
    : slowest;
}
