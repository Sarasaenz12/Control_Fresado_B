import type {
  Authorization,
  Charge,
  Discount,
  PaymentStatus,
  OrderArea,
  OrderPriority,
  OrderRecord,
  OrderSort,
} from '../domain/order.js';
import type { RequestDetails } from '../domain/order-request.js';
import type { QuoteAnswer, QuoteState } from '../domain/quote.js';
import type { WorkAnswers } from '../domain/work-answers.js';
import type { Work } from '../domain/work-edit.js';
import type { OrderStatus, StatusEvent } from '../domain/order-status.js';

export interface NewOrder {
  /** Ya normalizado (`00026`, `D001`). */
  number: string;
  client: string;
  /** Ficha elegida; sin ella, la orden solo trae el nombre escrito. */
  clientId?: string | null;
  /** Técnico del laboratorio; sin él, queda por asignar. */
  technicianId?: string | null;
  area: OrderArea;
  priority: OrderPriority;
  /** Informativo; nulo = no informado. */
  paymentStatus?: PaymentStatus | null;
  receivedAt: Date;
  procedures: {
    workType: string;
    pieces: number;
    teeth?: string | null;
    color?: string | null;
    answers?: WorkAnswers | null;
    /** Sin él, el trabajo queda sin precio registrado. */
    charge?: Charge;
  }[];
}

/** Pedido del catálogo: el número lo pone la base al guardarlo. */
export interface NewPlacedOrder extends Omit<NewOrder, 'number'> {
  letter: 'D' | 'T';
  requestKey: string;
  placedById: string;
  request: RequestDetails;
}

export interface AuthorizationChangeInput {
  orderId: string;
  procedureId: string;
  /** Estado que el servicio leyó: el cambio solo se aplica si el procedimiento sigue así. */
  from: Authorization;
  to: Authorization;
  /** Quien decide (Camila). */
  changedById: string;
  at: Date;
}

export interface AreaChangeInput {
  orderId: string;
  /** Área que el servicio leyó: el cambio solo se aplica si la orden sigue así. */
  from: OrderArea;
  to: OrderArea;
  /** Quien cambia (Camila). */
  changedById: string;
  at: Date;
}

export interface StatusChangeInput {
  orderId: string;
  event: StatusEvent;
  /** Qué falta o motivo; null al quitar lo que falta. */
  note: string | null;
  /** Estado que el servicio leyó: el cambio solo se aplica si la orden sigue así. */
  from: OrderStatus;
  to: OrderStatus;
  changedById: string;
  at: Date;
}

export interface ClientChangeInput {
  orderId: string;
  /** Ficha que el servicio leyó: el cambio solo se aplica si la orden sigue así. */
  from: { clientId: string | null; client: string };
  to: { clientId: string; client: string };
}

export interface TechnicianChangeInput {
  orderId: string;
  /** Técnico que el servicio leyó: el cambio solo se aplica si la orden sigue así. */
  from: string | null;
  to: string;
  /** Nombres para la bitácora. */
  names: { from: string | null; to: string };
}

export interface WorkEditInput {
  orderId: string;
  procedureId: string;
  before: Work;
  after: Work;
  /** Lo que se cobraba (para la bitácora) y lo que se va a cobrar. */
  charge: { from: Charge; to: Charge };
  authorization: Authorization;
  /** Aviso para el técnico, si ya lo estaba haciendo; sin él, el que hubiera se queda como está. */
  notice?: { at: Date; summary: string };
}

export interface QuoteChangeInput {
  orderId: string;
  procedureId: string;
  /** El trabajo en palabras, para la bitácora. */
  work: string;
  /** Lo que el servicio leyó: el cambio solo se aplica si el trabajo sigue así. */
  from: QuoteState;
  to: QuoteState;
  /** null = se escribió o corrigió el valor. */
  answer: QuoteAnswer | null;
  reason: string | null;
  /** null = responde el cliente desde el catálogo. */
  changedById: string | null;
  at: Date;
}

export interface UnitsChangeInput {
  orderId: string;
  procedureId: string;
  /** Corrección que el servicio leyó: el cambio solo se aplica si sigue así. */
  from: number | null;
  to: number | null;
  /** Para la bitácora: el trabajo y las unidades que se cobraban y se van a cobrar. */
  log: { work: string; before: number; after: number };
}

export interface MissingPriceInput {
  orderId: string;
  procedureId: string;
  unitPrice: number;
  /** Para la bitácora: el trabajo en palabras. */
  work: string;
}

export interface DiscountChangeInput {
  orderId: string;
  /** Descuento que el servicio leyó: el cambio solo se aplica si sigue así. */
  from: Discount | null;
  to: Discount | null;
}

export const QUOTE_FILTERS = ['WAITING'] as const;
export type QuoteFilter = (typeof QUOTE_FILTERS)[number];

export interface OrderFilter {
  area?: OrderArea;
  priority?: OrderPriority;
  /** Órdenes con al menos un procedimiento en esa autorización (p. ej. `PENDING_QUOTE`). */
  authorization?: Authorization;
  /** `WAITING`: órdenes no canceladas con algún trabajo que espera valor o respuesta. */
  quote?: QuoteFilter;
  /** Texto contenido en el número de orden. */
  number?: string;
  /** Texto contenido en el nombre del cliente (sin distinguir mayúsculas). */
  client?: string;
  /** Solo estas órdenes (las de una etapa). */
  ids?: string[];
  /** Órdenes unidas a esa ficha. */
  clientId?: string;
  /** Recibidas desde este instante (incluido) y antes de `receivedBefore`. */
  receivedFrom?: Date;
  receivedBefore?: Date;
  /** `recent` si no se indica. */
  sort?: OrderSort;
  limit: number;
  offset: number;
}

export interface OrderPage {
  items: OrderRecord[];
  /** Total que cumple el filtro, sin contar la paginación. */
  total: number;
}

/** Puerto de persistencia de órdenes (Prisma en producción, memoria en las pruebas). */
export abstract class OrderRepository {
  /** Más recientes primero (por fecha de recepción y luego por número); con `urgency`, Prime primero y luego las más antiguas. */
  abstract list(filter: OrderFilter): Promise<OrderPage>;
  abstract findById(id: string): Promise<OrderRecord | null>;
  /** Todas las órdenes con sus procedimientos (para el tablero de producción), las más antiguas primero. */
  abstract listAll(): Promise<OrderRecord[]>;
  /**
   * Crea la orden con sus procedimientos (autorizados; los que hay que cotizar, en espera) en una transacción.
   * Lanza `Conflict` (`ORDER_NUMBER_TAKEN`) si el número ya existe: lo decide la base, no una lectura previa.
   */
  abstract create(order: NewOrder): Promise<OrderRecord>;
  /**
   * Crea la orden con el siguiente número de su letra y lo que pidió el cliente, en una transacción. Si ese envío
   * (`requestKey`) ya entró, devuelve la misma orden.
   */
  abstract place(
    order: NewPlacedOrder,
  ): Promise<{ order: OrderRecord; isNew: boolean }>;
  /**
   * Cambia la autorización de un procedimiento y deja el rastro (de qué a qué, quién, cuándo) en una transacción.
   * Solo si sigue en `from`: si otra petición lo cambió antes lanza `Conflict` (`AUTHORIZATION_CHANGED`) y no
   * queda nada a medias. No toca el estado de pago ni borra nada.
   */
  abstract changeAuthorization(
    input: AuthorizationChangeInput,
  ): Promise<OrderRecord>;
  /**
   * Cambia el área de la orden y deja el rastro (anterior, nueva, quién, cuándo) en una transacción.
   * Solo si sigue en `from`: si otra petición la cambió antes lanza `Conflict` (`AREA_CHANGED`) y no queda nada a medias.
   */
  abstract changeArea(input: AreaChangeInput): Promise<OrderRecord>;
  /**
   * Cambia «falta información» o la cancelación y deja el rastro (qué, texto, quién, cuándo) en una transacción.
   * Solo si la orden sigue en `from`: si otra petición la cambió antes lanza `Conflict` (`ORDER_STATUS_CHANGED`).
   */
  abstract changeStatus(input: StatusChangeInput): Promise<OrderRecord>;
  /**
   * Une la orden con la ficha de un cliente y deja el rastro, en una transacción. Solo si sigue en `from`: si otra
   * petición la cambió antes lanza `Conflict` (`ORDER_CLIENT_CHANGED`).
   */
  abstract changeClient(input: ClientChangeInput): Promise<OrderRecord>;
  /**
   * Cambia el técnico de la orden y deja el rastro, en una transacción. Solo si sigue en `from`: si otra petición lo
   * cambió antes lanza `Conflict` (`ORDER_TECHNICIAN_CHANGED`).
   */
  abstract changeTechnician(input: TechnicianChangeInput): Promise<OrderRecord>;
  /** Agregar, cambiar y quitar un trabajo, cada uno con su rastro en la misma transacción. */
  abstract addWork(
    orderId: string,
    work: Work,
    charge: Charge,
  ): Promise<OrderRecord>;
  abstract editWork(input: WorkEditInput): Promise<OrderRecord>;
  /** Lo quitado no se borra: deja de aparecer en la orden. */
  abstract removeWork(
    orderId: string,
    procedure: Work & { id: string },
    at: Date,
  ): Promise<OrderRecord>;
  /** Corrige la cantidad a cobrar de un trabajo, con rastro. Si cambió antes lanza `Conflict` (`WORK_CHANGED`). */
  abstract changeUnits(input: UnitsChangeInput): Promise<OrderRecord>;
  /** Pone el precio, con rastro. Si ya lo tenía lanza `Conflict` (`WORK_CHANGED`). */
  abstract setMissingPrice(input: MissingPriceInput): Promise<OrderRecord>;
  /** Cotiza un trabajo o anota la respuesta, con rastro. Si cambió antes lanza `Conflict` (`WORK_CHANGED`). */
  abstract changeQuote(input: QuoteChangeInput): Promise<OrderRecord>;
  /** Pone, cambia o quita el descuento, con rastro. Si cambió antes lanza `Conflict` (`DISCOUNT_CHANGED`). */
  abstract changeDiscount(input: DiscountChangeInput): Promise<OrderRecord>;
  abstract findByNumber(number: string): Promise<OrderRecord | null>;
  /** Cambia solo el estado de pago (informativo); no toca autorización, área ni procedimientos. */
  abstract setPaymentStatus(
    id: string,
    status: PaymentStatus | null,
  ): Promise<void>;
}
