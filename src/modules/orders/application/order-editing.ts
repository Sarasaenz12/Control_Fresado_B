import type { WorkInput } from '../domain/work-edit.js';

/**
 * API pública para editar los trabajos de una orden desde quien sabe si ya se hicieron (order-tracking). Valida la orden,
 * limpia lo escrito y deja el rastro; quien la usa no toca las tablas.
 */
export abstract class OrderEditing {
  abstract addWork(orderId: string, work: WorkInput): Promise<unknown>;
  /** `inProductionSince`: desde cuándo se está haciendo; con él, al técnico le sale marcado lo que cambió. */
  abstract editWork(
    orderId: string,
    procedureId: string,
    work: WorkInput,
    inProductionSince: Date | null,
  ): Promise<unknown>;
  abstract removeWork(orderId: string, procedureId: string): Promise<unknown>;
}
