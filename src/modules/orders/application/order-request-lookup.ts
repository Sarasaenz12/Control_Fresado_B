import type { RequestDetails } from '../domain/order-request.js';

export interface RequestRecord extends RequestDetails {
  /** Quién declaró la autorización del paciente; null si no hay paciente o vino del formulario. */
  consent: { by: string; at: Date } | null;
}

export interface OrderFileRecord {
  id: string;
  position: number;
  /** Guardado en Vantia; null si es un enlace al Drive. */
  stored: { key: string; name: string; size: number } | null;
  url: string | null;
  /** null si llegó del formulario o lo mandó el cliente desde el catálogo. */
  uploadedBy: string | null;
  uploadedAt: Date;
}

/** API pública de lectura de lo que pidió el cliente. Trae al paciente: quien la use responde por quién lo ve. */
export abstract class OrderRequestLookup {
  /** null si nunca se escribió nada. */
  abstract find(orderId: string): Promise<RequestRecord | null>;
  /** Los que no se han quitado, en orden. */
  abstract listFiles(orderId: string): Promise<OrderFileRecord[]>;
  /** Nombre del paciente por orden; las que no lo tienen no aparecen. */
  abstract patientNames(orderIds: string[]): Promise<Map<string, string>>;
}
