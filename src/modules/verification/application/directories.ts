import type {
  Area,
  Authorization,
  DiscSeriesCode,
} from '../domain/verification.js';

export interface OrderSnapshot {
  id: string;
  /** Número de la orden (`00026`) y cliente: para mostrarla en listas de varias órdenes. */
  number: string;
  client: string;
  area: Area;
  /** Cuándo llegó la orden: las listas van de la más reciente a la más antigua. */
  receivedAt: Date;
  procedures: {
    id: string;
    workType: string;
    pieces: number;
    authorization: Authorization;
  }[];
}

export interface ProcedureTarget {
  orderId: string;
  orderArea: Area;
  procedure: { id: string; authorization: Authorization };
}

/** Lo que verificación necesita saber de las órdenes (se alimenta de la API pública del módulo orders). */
export abstract class OrderDirectory {
  /** La orden con sus procedimientos, o null si no existe. */
  abstract get(orderId: string): Promise<OrderSnapshot | null>;
  /** Todas las órdenes, con sus procedimientos (para el resumen de verificación). */
  abstract listAll(): Promise<OrderSnapshot[]>;
  /** null si la orden no existe; `procedure` es null si no pertenece a esa orden. */
  abstract find(
    orderId: string,
    procedureId: string,
  ): Promise<{
    orderId: string;
    orderArea: Area;
    procedure: ProcedureTarget['procedure'] | null;
  } | null>;
}

export interface DiscTarget {
  id: string;
  series: DiscSeriesCode | null;
  everDelivered: boolean;
}

/** Lo que verificación necesita saber de los discos (API pública del módulo discs). */
export abstract class DiscDirectory {
  abstract find(id: string): Promise<DiscTarget | null>;
}
