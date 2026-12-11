import {
  detectFileType,
  safeFileName as safeName,
  type FileType,
} from '../../../common/storage/file-type.js';

export { detectFileType };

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

export interface AttachmentProblem {
  code: 'ATTACHMENT_EMPTY' | 'ATTACHMENT_TOO_LARGE' | 'ATTACHMENT_TYPE_INVALID';
  message: string;
}

/** Valida tamaño y tipo. Devuelve el primer problema o null (el dominio no lanza errores de HTTP). */
export function findAttachmentProblem(
  bytes: Uint8Array,
  maxBytes: number,
): AttachmentProblem | null {
  if (bytes.length === 0)
    return { code: 'ATTACHMENT_EMPTY', message: 'El archivo está vacío.' };
  if (bytes.length > maxBytes) {
    return {
      code: 'ATTACHMENT_TOO_LARGE',
      message: `El archivo supera el máximo de ${Math.floor(maxBytes / 1024 / 1024)} MB.`,
    };
  }
  if (!detectFileType(bytes)) {
    return {
      code: 'ATTACHMENT_TYPE_INVALID',
      message: 'Solo se aceptan PDF o imágenes PNG/JPEG.',
    };
  }
  return null;
}
