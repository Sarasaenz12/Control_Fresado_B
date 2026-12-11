/**
 * Forma única de toda respuesta de error de la API: solo lo que el cliente necesita.
 * El identificador de la petición viaja en la cabecera `x-request-id` y la ruta ya la conoce quien llama.
 */
export interface ErrorResponse {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}
