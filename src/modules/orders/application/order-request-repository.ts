import type { RequestDetails } from '../domain/order-request.js';
import type { SheetRequest } from '../domain/order-sheet.js';
import {
  OrderRequestLookup,
  type OrderFileRecord,
  type RequestRecord,
} from './order-request-lookup.js';

export type { OrderFileRecord, RequestRecord };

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
export abstract class OrderRequestRepository extends OrderRequestLookup {
  /** Guarda con rastro. La bitácora dice que el paciente cambió, nunca quién es. */
  abstract save(input: SaveRequestInput): Promise<RequestRecord>;
  /** Escribe lo de la hoja solo si la orden no tiene nada guardado: lo de Vantia no se pisa. */
  abstract fillFromSheet(orderId: string, request: SheetRequest): Promise<void>;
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
