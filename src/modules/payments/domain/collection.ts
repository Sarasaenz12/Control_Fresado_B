import type { OrderBalance } from '../../orders/index.js';

/**
 * Grupos de la pantalla Pagos. `OWED` = por cobrar (pendientes y parciales); `REFUND` = hay plata por devolver;
 * `TO_REVIEW` = el cliente subió un comprobante y nadie lo ha revisado.
 */
export const COLLECTIONS = [
  'OWED',
  'PENDING',
  'PARTIAL',
  'PAID',
  'REFUND',
  'TO_REVIEW',
] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Grupos en que sale una orden según su saldo. Una pagada con saldo a favor sale en dos; una cancelada, solo si hay que devolver. */
export function collectionsOf(
  { status, toReturn }: Pick<OrderBalance, 'status' | 'toReturn'>,
  cancelled: boolean,
): Collection[] {
  const refund: Collection[] = toReturn > 0 ? ['REFUND'] : [];
  if (cancelled) return refund;
  return status === 'PAID' ? ['PAID', ...refund] : ['OWED', status, ...refund];
}
