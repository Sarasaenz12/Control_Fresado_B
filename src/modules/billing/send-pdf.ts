import type { Response } from 'express';
import type { PaperFile } from './application/papers.service.js';

/** Muestra un papel en el navegador, con su nombre. */
export const sendPdf = (res: Response, file: PaperFile) =>
  res
    .setHeader('Content-Type', 'application/pdf')
    .setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    )
    .setHeader('X-Content-Type-Options', 'nosniff')
    .send(file.bytes);
