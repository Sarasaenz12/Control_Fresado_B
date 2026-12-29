import type { ClientType } from '../../clients/index.js';
import type { WorkAnswers } from '../domain/work-answers.js';
import type { OrderPriority } from '../domain/order.js';
import type { RequestDetails } from '../domain/order-request.js';
import type { OrderView } from './order-view.js';

/** Un trabajo ya comprobado contra el catálogo, con su precio de hoy. */
export interface PlacedWork {
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
  /** Lo que respondió y no cabe en dientes ni color. */
  answers: WorkAnswers | null;
  /** Pesos por unidad; null = a cotizar. */
  unitPrice: number | null;
}

export interface PlacedOrder {
  /** La pone el catálogo: el mismo pedido enviado dos veces es una sola orden. */
  requestKey: string;
  /** Cuenta que lo envió, y que declaró la autorización del paciente. */
  accountId: string;
  client: { id: string; name: string; type: ClientType };
  priority: OrderPriority;
  works: PlacedWork[];
  request: RequestDetails;
}

/** API pública para que otro módulo entregue una orden pedida por un cliente. */
export abstract class OrderIntake {
  /** Le da su número (`D` o `T`) y la deja lista para producción. `isNew` es falso si ese envío ya había entrado. */
  abstract place(
    order: PlacedOrder,
  ): Promise<{ order: OrderView; isNew: boolean }>;
  /** Archivo que manda el cliente a su orden. */
  abstract addFile(
    orderId: string,
    file: { name: string; bytes: Buffer },
  ): Promise<{ id: string; name: string | null }>;
}
