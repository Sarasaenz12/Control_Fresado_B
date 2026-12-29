/**
 * Acciones que quedan en la bitácora. El nombre es `ENTIDAD_ACCIÓN` en pasado; se agregan aquí al auditar algo nuevo.
 * Todo movimiento de disco, cambio de estado, cambio de área, corrección y acción administrativa tiene la suya.
 */
export const AUDIT_ACTIONS = [
  // Discos
  'DISC_NUMBER_ASSIGNED',
  'DISC_NUMBER_CORRECTED',
  'DISC_HISTORICAL_CODE_SET',
  'DISC_HISTORICAL_REGISTERED',
  'DISC_DELIVERED',
  'DISC_RETURNED',
  // Inventario
  'INTAKE_CREATED',
  'INTAKE_ATTACHMENT_SET',
  'CATALOG_ITEM_CREATED',
  'CATALOG_ITEM_UPDATED',
  'REFERENCE_CREATED',
  'REFERENCE_UPDATED',
  'GENERAL_MIN_STOCK_SET',
  // Órdenes
  'ORDER_CREATED',
  'ORDER_PAYMENT_SYNCED',
  'ORDER_PROCEDURE_AUTHORIZATION_CHANGED',
  'ORDER_AREA_CHANGED',
  'ORDER_CLIENT_CHANGED',
  'ORDER_TECHNICIAN_ASSIGNED',
  'ORDER_WORK_ADDED',
  'ORDER_WORK_EDITED',
  'ORDER_WORK_REMOVED',
  'ORDER_UNITS_CHANGED',
  'ORDER_PRICE_SET',
  'ORDER_QUOTE_VALUED',
  'ORDER_QUOTE_ANSWERED',
  'ORDER_DISCOUNT_CHANGED',
  'ORDER_PAYMENT_RECORDED',
  'ORDER_PAYMENT_VOIDED',
  'ORDER_PAYMENT_RECEIPT_SET',
  'ORDER_RECEIPT_SENT',
  'ORDER_RECEIPT_REJECTED',
  'ORDER_INVOICE_ISSUED',
  'ORDER_REQUEST_UPDATED',
  'ORDER_FILE_ADDED',
  'ORDER_FILE_REMOVED',
  'ORDER_DOCUMENT_ATTACHED',
  'ORDER_DOCUMENT_LINKED',
  // Estados de la orden completa
  'ORDER_MISSING_INFO_MARKED',
  'ORDER_MISSING_INFO_CLEARED',
  'ORDER_CANCELLED',
  'ORDER_REOPENED',
  // Clientes
  'CLIENT_CREATED',
  'CLIENT_UPDATED',
  // Catálogo de productos: el precio tiene su propia acción, y sus entradas son el historial de precios.
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'PRODUCT_VERSION_SAVED',
  'PRODUCT_PRICE_CHANGED',
  'PRODUCT_PHOTO_CHANGED',
  // Verificación y producción
  'VERIFICATION_CREATED',
  'VERIFICATION_REVERTED',
  'REPROCESS_CREATED',
  'REPROCESS_REVERTED',
  // La discrepancia se calcula (no se guarda): su aparición y su resolución automática quedan aquí.
  'DISCREPANCY_DETECTED',
  'DISCREPANCY_RESOLVED',
  'PRODUCTION_STATE_CHANGED',
  // Datos de VANTIA que salen en los papeles
  'LAB_PROFILE_UPDATED',
  'LAB_LOGO_CHANGED',
  'LAB_TRANSFER_QR_CHANGED',
  // Usuarios
  'USER_CREATED',
  'USER_UPDATED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Datos de antes/después: solo lo que cambia o identifica el registro (nunca contraseñas ni claves). */
export type AuditData = Record<string, unknown>;

/** Lo que cada módulo entrega al registrar. Quién y cuándo los pone la bitácora, no quien llama. */
export interface AuditInput {
  action: AuditAction;
  /** Nombre del tipo de registro afectado (`Disc`, `Order`…). */
  entity: string;
  entityId: string;
  before?: AuditData | null;
  after?: AuditData | null;
  /** Motivo, cuando la acción lo exige (correcciones, reaperturas). */
  reason?: string | null;
  /** Solo si no hay usuario en la petición y se conoce uno (p. ej. una tarea). Nulo = el sistema. */
  actorId?: string | null;
}
