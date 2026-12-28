import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerOptions } from '@nestjs/throttler';

/** Ventana de los límites: todo se expresa «por minuto» para que sea fácil de configurar y de explicar. */
const WINDOW_MS = 60_000;

/** Rutas donde se prueban credenciales o sesiones: tienen un límite más estricto que el resto. */
const AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/portal/auth/register',
  '/api/portal/auth/login',
  '/api/portal/auth/refresh',
  '/api/portal/auth/forgot-password',
  '/api/portal/auth/reset-password',
];

/** ¿La URL pedida es de inicio o renovación de sesión? (ignora la query) */
export function isAuthRoute(url: string): boolean {
  const path = url.split('?')[0] ?? '';
  return AUTH_PATHS.includes(path);
}

/**
 * Límites de peticiones por IP: uno general y otro estricto para las rutas de `AUTH_PATHS`.
 * Frenan la fuerza bruta y el abuso; no deciden qué acciones puede hacer cada rol (eso es de los guards).
 */
export function rateLimitConfig(limits: {
  general: number;
  auth: number;
}): ThrottlerOptions[] {
  return [
    { name: 'default', ttl: WINDOW_MS, limit: limits.general },
    {
      name: 'auth',
      ttl: WINDOW_MS,
      limit: limits.auth,
      skipIf: (ctx: ExecutionContext) =>
        !isAuthRoute(
          ctx.switchToHttp().getRequest<{ originalUrl?: string }>()
            .originalUrl ?? '',
        ),
    },
  ];
}
