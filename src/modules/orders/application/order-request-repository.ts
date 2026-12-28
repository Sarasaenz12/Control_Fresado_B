import type { RequestDetails } from '../domain/order-request.js';
import type { SheetRequest } from '../domain/order-sheet.js';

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

export interface SaveRequestInput {
  orderId: string;
  details: RequestDetails;
  /** Declaración nueva; sin ella se conserva la que hubiera (o se borra, si ya no hay paciente). */
  consent: { byId: string; at: Date } | null;
}

export interface NewOrderFile {
  orderId: string;
  key: string;
  name: string;
  size: number;
  /** null = lo mandó el cliente desde el catálogo. */
  uploadedById: string | null;
  at: Date;
}

/** Puerto de lo que pide el cliente (observaciones, medio de pago, paciente) y sus archivos. */
export abstract class OrderRequestRepository {
  /** null si nunca se escribió nada. */
  abstract find(orderId: string): Promise<RequestRecord | null>;
  /** Guarda con rastro. La bitácora dice que el paciente cambió, nunca quién es. */
  abstract save(input: SaveRequestInput): Promise<RequestRecord>;
  /** Escribe lo de la hoja solo si la orden no tiene nada guardado: lo de Vantia no se pisa. */
  abstract fillFromSheet(orderId: string, request: SheetRequest): Promise<void>;
  /** Los que no se han quitado, en orden. */
  abstract listFiles(orderId: string): Promise<OrderFileRecord[]>;
  /** Le da el siguiente puesto. Lanza `Conflict` (`ORDER_FILES_FULL`) si la orden ya tiene el máximo. */
  abstract addFile(file: NewOrderFile): Promise<OrderFileRecord>;
  /** Olvida nombre, clave y enlace; queda el puesto. Lanza `Conflict` (`ORDER_FILE_REMOVED`) si ya se quitó. */
  abstract removeFile(
    orderId: string,
    file: OrderFileRecord,
    reason: string,
    at: Date,
  ): Promise<void>;
}
