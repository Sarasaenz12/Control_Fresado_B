/** Forma única de toda respuesta de error de la API. */
export interface ErrorResponse {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  path: string;
  timestamp: string;
}
