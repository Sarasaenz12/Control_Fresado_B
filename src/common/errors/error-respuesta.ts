/** Forma única de toda respuesta de error de la API. */
export interface ErrorRespuesta {
  estado: number;
  codigo: string;
  mensaje: string;
  detalle?: unknown;
  idPeticion?: string;
  ruta: string;
  fecha: string;
}
