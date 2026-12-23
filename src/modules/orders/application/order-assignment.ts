/**
 * API pública para asignar el técnico de una orden desde producción, que verifica antes que no esté entregada completa.
 * Valida que sea un técnico activo y deja el rastro; quien la usa no toca las tablas.
 */
export abstract class OrderAssignment {
  abstract assignTechnician(
    orderId: string,
    technicianId: string,
  ): Promise<unknown>;
}
