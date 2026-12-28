export const FILE_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;
export type FileType = (typeof FILE_TYPES)[number];

/**
 * Tipo real del archivo según sus primeros bytes. No se confía en el `Content-Type` que declara el cliente:
 * cualquiera puede llamar «factura.pdf» a un ejecutable.
 */
export function detectFileType(bytes: Uint8Array): FileType | null {
  const startsWith = (...signature: number[]) =>
    signature.length > 0 && signature.every((b, i) => bytes[i] === b);
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return 'application/pdf'; // %PDF
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return 'image/png';
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  return null;
}

/**
 * El navegador manda el nombre en UTF-8, pero el lector de formularios lo entrega como latin1 («PeÃ±a»). Se rehace solo
 * si de verdad era UTF-8; un nombre que ya venía bien no cambia.
 */
function repairEncoding(name: string): string {
  const bytes = Buffer.from(name, 'latin1');
  if (bytes.toString('latin1') !== name) return name; // tiene letras que latin1 no conoce
  const decoded = bytes.toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
}

/** Nombre solo para mostrar/descargar: sin carpetas ni caracteres de control, con largo acotado. */
export function safeFileName(raw: string, fallback = 'archivo'): string {
  const base = repairEncoding(raw).split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const clean = base
    .replace(/[\u0000-\u001f"]/g, '')
    .trim()
    .slice(0, 120);
  return clean || fallback;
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
