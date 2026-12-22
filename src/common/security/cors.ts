import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ErrorResponse } from '../errors/error-response.js';

/** Un origen es «esquema://host[:puerto]»: sin ruta, sin comodines y solo http o https. */
function normalizeOrigin(raw: string): string | null {
  if (raw === '*' || raw.includes('*')) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.pathname !== '/' || raw.endsWith('/')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Lista de orígenes permitidos a partir de `CORS_ORIGIN` (separados por coma).
 * Lanza si alguno no es un origen válido: un `*`, una ruta o un valor mal escrito no deben abrir la API en silencio.
 */
export function parseCorsOrigins(raw: string): string[] {
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error('CORS_ORIGIN no puede estar vacía');
  return parts.map((part) => {
    const origin = normalizeOrigin(part);
    if (!origin)
      throw new Error(
        `CORS_ORIGIN contiene un origen inválido («${part}»): usa esquema://host[:puerto], sin comodines ni rutas`,
      );
    return origin;
  });
}

/**
 * CORS cerrado: solo esos orígenes, los métodos y cabeceras que la API usa, y con credenciales
 * (la cookie de refresco) únicamente para esos mismos orígenes. El navegador guarda la respuesta del
 * preflight 10 minutos.
 */
export function corsOptions(origins: string[]): CorsOptions {
  return {
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Content-Disposition', 'Retry-After', 'X-Request-Id'],
    maxAge: 600,
  };
}

/** Rutas que se autentican con la cookie de refresco: son las que un sitio ajeno podría intentar usar (CSRF). */
const COOKIE_PATHS = [
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/portal/auth/refresh',
  '/api/portal/auth/logout',
];
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defensa en profundidad contra CSRF, además de `SameSite=Strict`: si una petición con cookie trae
 * `Origin` y no es uno de los permitidos, se rechaza. Sin `Origin` (curl, servidor a servidor) pasa:
 * un navegador siempre lo manda en un POST entre orígenes.
 */
export function cookieOriginGuard(origins: string[]): RequestHandler {
  const allowed = new Set(origins);
  return (req: Request, res: Response, next: NextFunction) => {
    const path = req.path;
    const origin = req.headers.origin;
    if (
      SAFE_METHODS.has(req.method) ||
      !COOKIE_PATHS.includes(path) ||
      origin === undefined ||
      allowed.has(origin)
    ) {
      next();
      return;
    }
    const body: ErrorResponse = {
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
      message: 'Origen no permitido.',
    };
    res.status(403).json(body);
  };
}

/** Las respuestas de la API llevan datos de sesión y del laboratorio: ni el navegador ni un proxy deben guardarlas. */
export const noStore: RequestHandler = (req, res, next) => {
  if (req.path.startsWith('/api/') && !req.path.startsWith('/api/docs'))
    res.setHeader('Cache-Control', 'no-store');
  next();
};
