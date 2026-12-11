import type { OrderRecord } from '../domain/order.js';

/** API pública de lectura de órdenes para otros módulos (verificación). Quien la usa no toca las tablas. */
export abstract class OrdersLookup {
  abstract findById(id: string): Promise<OrderRecord | null>;
}
