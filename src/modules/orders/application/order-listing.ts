import type { OrderListQuery, OrderListView } from './orders.service.js';

/** API pública para listar órdenes con los mismos filtros de `GET /api/orders`. */
export abstract class OrderListing {
  abstract list(query: OrderListQuery): Promise<OrderListView>;
}
