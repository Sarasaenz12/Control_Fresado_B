import type {
  Authorization,
  OrderArea,
  OrderPriority,
  OrderRecord,
} from '../domain/order.js';

export interface NewOrder {
  /** Ya normalizado (5 dígitos). */
  number: string;
  client: string;
  area: OrderArea;
  priority: OrderPriority;
  receivedAt: Date;
  procedures: { workType: string; pieces: number }[];
}

export interface OrderFilter {
  area?: OrderArea;
  priority?: OrderPriority;
  /** Órdenes con al menos un procedimiento en esa autorización (p. ej. `PENDING_QUOTE`). */
  authorization?: Authorization;
  /** Texto contenido en el número de orden. */
  number?: string;
  /** Texto contenido en el nombre del cliente (sin distinguir mayúsculas). */
  client?: string;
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
  /** Más recientes primero (por fecha de recepción y luego por número). */
  abstract list(filter: OrderFilter): Promise<OrderPage>;
  abstract findById(id: string): Promise<OrderRecord | null>;
  /**
   * Crea la orden con sus procedimientos (todos autorizados) en una transacción.
   * Lanza `Conflict` (`ORDER_NUMBER_TAKEN`) si el número ya existe: lo decide la base, no una lectura previa.
   */
  abstract create(order: NewOrder): Promise<OrderRecord>;
}
