import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Asigna un identificador a cada petición (acepta el de entrada si es un UUID) y lo devuelve en `x-request-id`. */
export function requestId(
  req: Request & { id?: string; requestPath?: string },
  res: Response,
  next: NextFunction,
) {
  const incoming = req.header('x-request-id');
  req.id = incoming && UUID.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', req.id);
  // Ruta pedida tal cual (con /api), sin query: el enrutador de Nest reescribe req.url más adelante
  req.requestPath = (req.originalUrl ?? req.url ?? '').split('?')[0];
  next();
}
