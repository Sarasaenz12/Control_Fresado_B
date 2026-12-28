import { describe, expect, it } from 'vitest';
import { isAuthRoute, rateLimitConfig } from './rate-limit.js';

describe('rateLimitConfig', () => {
  it('convierte los límites por minuto a la ventana de 60 s', () => {
    const [general, auth] = rateLimitConfig({ general: 300, auth: 20 });
    expect(general).toMatchObject({ name: 'default', ttl: 60_000, limit: 300 });
    expect(auth).toMatchObject({ name: 'auth', ttl: 60_000, limit: 20 });
  });

  it('el límite estricto solo corre en las rutas de sesión', () => {
    const [general, auth] = rateLimitConfig({ general: 300, auth: 20 });
    expect(general?.skipIf).toBeUndefined();
    const ctx = (url: string) =>
      ({
        switchToHttp: () => ({ getRequest: () => ({ originalUrl: url }) }),
      }) as never;
    expect(auth?.skipIf?.(ctx('/api/auth/login'))).toBe(false);
    expect(auth?.skipIf?.(ctx('/api/users'))).toBe(true);
  });
});

describe('isAuthRoute', () => {
  it.each([
    ['/api/auth/login', true],
    ['/api/auth/refresh', true],
    ['/api/auth/login?x=1', true],
    ['/api/portal/auth/register', true],
    ['/api/portal/auth/login', true],
    ['/api/portal/auth/refresh', true],
    ['/api/portal/auth/forgot-password', true],
    ['/api/portal/auth/reset-password', true],
    ['/api/auth/logout', false],
    ['/api/orders', false],
  ])('%s → %s', (url, expected) => {
    expect(isAuthRoute(url)).toBe(expected);
  });
});
