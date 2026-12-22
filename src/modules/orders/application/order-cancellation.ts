/**
 * API pública para cancelar una orden desde otro módulo (producción, que verifica antes que nada esté entregado).
 * Valida el motivo y el estado de la orden y deja el rastro; quien la usa no toca las tablas.
 */
export abstract class OrderCancellation {
  abstract cancel(
    orderId: string,
    reason: string,
    changedById: string,
  ): Promise<unknown>;
}
