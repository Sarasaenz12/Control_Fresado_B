import type { Technician } from '../../users/index.js';
import type { ProductionLookup } from './production-lookup.js';
import type {
  Authorization,
  Priority,
  ProductionState,
} from '../domain/production.js';

export interface OrderSnapshot {
  id: string;
  number: string;
  client: string;
  area: 'LAB' | 'CLINIC';
  priority: Priority;
  receivedAt: Date;
  /** Qué le falta a la orden; null = nada. Solo avisa. */
  missingInfo: string | null;
  cancelled: boolean;
  /** Técnico asignado; null = sin asignar. */
  technicianId: string | null;
  procedures: {
    id: string;
    workType: string;
    pieces: number;
    teeth: string | null;
    color: string | null;
    details?: string | null;
    authorization: Authorization;
    /** Último cambio hecho mientras se producía. */
    edit?: { at: Date; summary: string } | null;
  }[];
}

/** Lo que producción necesita saber de las órdenes (se alimenta de la API pública del módulo orders). */
export abstract class OrderDirectory {
  abstract listAll(): Promise<OrderSnapshot[]>;
  abstract get(orderId: string): Promise<OrderSnapshot | null>;
  /** Asigna el técnico por la API pública de orders (valida que esté activo y deja el rastro). */
  abstract assignTechnician(
    orderId: string,
    technicianId: string,
  ): Promise<void>;
  /** Cancela la orden por la API pública de orders (valida motivo y estado de la orden, y deja el rastro). */
  abstract cancel(
    orderId: string,
    reason: string,
    changedById: string,
  ): Promise<void>;
}

export interface StateRow {
  procedureId: string;
  state: ProductionState;
  updatedAt: Date;
}

export interface MoveInput {
  orderId: string;
  procedureId: string;
  /** Estado que el servicio leyó: el cambio solo se aplica si el procedimiento sigue así. */
  from: ProductionState;
  to: ProductionState;
  changedById: string;
  /** Motivo ya normalizado, o null. */
  reason: string | null;
  at: Date;
}

export interface ChangeRecord {
  id: string;
  orderId: string;
  procedureId: string;
  from: ProductionState;
  to: ProductionState;
  reason: string | null;
  changedById: string;
  changedAt: Date;
}

/** Nombres de usuarios (se alimenta de la API pública del módulo users). */
export abstract class UserDirectory {
  /** Nombre por id; los ids que no existen no aparecen. */
  abstract names(ids: string[]): Promise<Map<string, string>>;
  /** Técnicos activos del laboratorio, por nombre. */
  abstract technicians(): Promise<Technician[]>;
}

/** Puerto de persistencia del estado de producción (Prisma en producción, memoria en las pruebas). */
export abstract class ProductionRepository implements ProductionLookup {
  async progress() {
    const rows = await this.listStates();
    return new Map(
      rows.map((r) => [r.procedureId, { state: r.state, since: r.updatedAt }]),
    );
  }
  /** Las filas que existen; un procedimiento sin fila está en Recibida. */
  abstract listStates(): Promise<StateRow[]>;
  abstract findState(procedureId: string): Promise<StateRow | null>;
  /** Cambios con `from <= changedAt < to`, opcionalmente de un usuario; en el orden en que ocurrieron. */
  abstract listChanges(filter: {
    from: Date;
    to: Date;
    changedById?: string;
  }): Promise<ChangeRecord[]>;
  /**
   * Cambia el estado y deja el rastro en el historial (de qué a qué, quién, cuándo, motivo) en una sola transacción.
   * Solo si el procedimiento sigue en `from` (la base es el candado): si otra petición lo movió antes lanza
   * `Conflict` (`PRODUCTION_STATE_CHANGED`) y no queda nada a medias.
   */
  abstract move(input: MoveInput): Promise<StateRow>;
}
