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

/** Nombre solo para mostrar/descargar: sin carpetas ni caracteres de control, con largo acotado. */
export function safeFileName(raw: string, fallback = 'archivo'): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const clean = base
    .replace(/[\u0000-\u001f"]/g, '')
    .trim()
    .slice(0, 120);
  return clean || fallback;
}
