import type { OrderRecord } from '../../domain/order.js';
import { OrderRepository, type OrderFilter } from '../order-repository.js';

/** Repositorio en memoria para las pruebas del servicio. */
export class InMemoryOrders extends OrderRepository {
  constructor(private readonly rows: OrderRecord[] = []) {
    super();
  }

  list(filter: OrderFilter) {
    const client = filter.client?.toLowerCase();
    const matching = this.rows
      .filter(
        (o) =>
          (!filter.area || o.area === filter.area) &&
          (!filter.priority || o.priority === filter.priority) &&
          (!filter.authorization ||
            o.procedures.some(
              (p) => p.authorization === filter.authorization,
            )) &&
          (!filter.number || o.number.includes(filter.number)) &&
          (!client || o.client.toLowerCase().includes(client)),
      )
      .sort(
        (a, b) =>
          b.receivedAt.getTime() - a.receivedAt.getTime() ||
          a.number.localeCompare(b.number),
      );
    return Promise.resolve({
      items: matching.slice(filter.offset, filter.offset + filter.limit),
      total: matching.length,
    });
  }

  findById(id: string) {
    return Promise.resolve(this.rows.find((o) => o.id === id) ?? null);
  }
}
