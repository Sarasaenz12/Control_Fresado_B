import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Asigna un identificador a cada petición (acepta el de entrada si es un UUID) y lo devuelve en `x-request-id`. */
export function idPeticion(
  req: Request & { id?: string; ruta?: string },
  res: Response,
  next: NextFunction,
) {
  const entrante = req.header('x-request-id');
  req.id = entrante && UUID.test(entrante) ? entrante : randomUUID();
  res.setHeader('x-request-id', req.id);
  // Ruta pedida tal cual (con /api), sin query: el enrutador de Nest reescribe req.url más adelante
  req.ruta = (req.originalUrl ?? req.url ?? '').split('?')[0];
  next();
}
