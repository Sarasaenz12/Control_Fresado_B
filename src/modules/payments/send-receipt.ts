import type { Response } from 'express';

/** Siempre como descarga: el archivo lo mandó alguien de afuera y no se abre dentro de la página. */
export function sendReceipt(
  res: Response,
  file: { name: string; mimeType: string; bytes: Buffer },
) {
  res
    .setHeader('Content-Type', file.mimeType)
    .setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    )
    .setHeader('X-Content-Type-Options', 'nosniff')
    .send(file.bytes);
}
