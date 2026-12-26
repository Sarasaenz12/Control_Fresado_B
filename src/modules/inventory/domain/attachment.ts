import {
  detectFileType,
  findAttachmentProblem,
  safeFileName as safeName,
  type FileType,
} from '../../../common/storage/file-type.js';

export { detectFileType, findAttachmentProblem };

/** Nombre para mostrar de la factura; si queda vacío, «factura». */
export const safeFileName = (raw: string) => safeName(raw, 'factura');

export type AttachmentType = FileType;

/** Datos del adjunto de un ingreso (el archivo vive en el almacenamiento; aquí solo su descripción). */
export interface AttachmentMeta {
  /** Clave en el almacenamiento, generada por el servidor (nunca el nombre que manda el cliente). */
  key: string;
  /** Nombre original, solo para mostrarlo y para la descarga. */
  name: string;
  mimeType: AttachmentType;
  size: number;
}
