import { NotFound } from '../../../common/errors/domain-error.js';
import type {
  ListOrdersQueryDto,
  OrderListing,
  OrderRecord,
  OrdersLookup,
} from '../../orders/index.js';
import type { ProductionLookup, WorkProgress } from '../../production/index.js';
import type { VerificationLookup } from '../../verification/index.js';
import { stageOf, type OpenStage, type OrderStage } from '../domain/stage.js';

/** En qué va una orden: su etapa y, por trabajo, si se entregó y cuántas piezas ya tienen disco. */
export interface OrderTracking {
  stage: OrderStage;
  procedures: {
    procedureId: string;
    state: WorkProgress['state'];
    delivered: boolean;
    withDisc: number;
  }[];
}

/**
 * Une lo que saben órdenes, producción y verificación para decir en qué etapa va cada orden. No guarda nada propio.
 * Recorre todas las órdenes, como el tablero: sirve para el volumen de un laboratorio pequeño.
 */
export class OrderTrackingService {
  constructor(
    private readonly orders: OrdersLookup,
    private readonly listing: OrderListing,
    private readonly production: ProductionLookup,
    private readonly verifications: VerificationLookup,
  ) {}

  /** Órdenes de una etapa, con los mismos filtros y paginación de la lista general. */
  async list(stage: OpenStage, query: ListOrdersQueryDto) {
    const ids = (await this.idsByStage())[stage];
    return this.listing.list({ ...query, ids });
  }

  async counts(): Promise<Record<OpenStage, number>> {
    const ids = await this.idsByStage();
    return { PENDING: ids.PENDING.length, REVIEW: ids.REVIEW.length };
  }

  async of(orderId: string): Promise<OrderTracking> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    const track = await this.tracker();
    return track(order);
  }

  private async idsByStage(): Promise<Record<OpenStage, string[]>> {
    const [orders, track] = await Promise.all([
      this.orders.listAll(),
      this.tracker(),
    ]);
    const ids: Record<OrderStage, string[]> = {
      PENDING: [],
      REVIEW: [],
      CLOSED: [],
    };
    for (const order of orders) ids[track(order).stage].push(order.id);
    return ids;
  }

  private async tracker() {
    const [progress, withDisc] = await Promise.all([
      this.production.progress(),
      this.verifications.validPieces(),
    ]);
    return (order: OrderRecord): OrderTracking => {
      const procedures = order.procedures.map((p) => ({
        procedureId: p.id,
        authorization: p.authorization,
        pieces: p.pieces,
        state: progress.get(p.id)?.state ?? ('RECEIVED' as const),
        delivered: progress.get(p.id)?.state === 'DELIVERED',
        withDisc: withDisc.get(p.id) ?? 0,
      }));
      return {
        stage: stageOf({ cancelled: order.cancellation !== null, procedures }),
        procedures: procedures.map((p) => ({
          procedureId: p.procedureId,
          state: p.state,
          delivered: p.delivered,
          withDisc: p.withDisc,
        })),
      };
    };
  }
}
