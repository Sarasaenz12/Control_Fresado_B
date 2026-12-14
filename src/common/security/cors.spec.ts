import type { Request, Response } from 'express';
import {
  cookieOriginGuard,
  corsOptions,
  noStore,
  parseCorsOrigins,
} from './cors.js';

function run(
  handler: (req: Request, res: Response, next: () => void) => void,
  req: Partial<Request>,
) {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
  };
  let nextCalled = false;
  handler(req as Request, res as unknown as Response, () => {
    nextCalled = true;
  });
  return { res, nextCalled };
}

describe('parseCorsOrigins', () => {
  it('normaliza una lista con espacios y puertos', () => {
    expect(
      parseCorsOrigins(' https://app.vantia.co , http://localhost:5173 '),
    ).toEqual(['https://app.vantia.co', 'http://localhost:5173']);
  });

  it.each([
    '*',
    'https://*.vantia.co',
    'https://app.vantia.co/',
    'https://app.vantia.co/ruta',
    'ftp://app.vantia.co',
    'app.vantia.co',
    'https://user:pass@app.vantia.co',
    '',
    ' , ',
  ])('rechaza %j', (value) => {
    expect(() => parseCorsOrigins(value)).toThrow(/CORS_ORIGIN/);
  });
});

describe('corsOptions', () => {
  it('permite credenciales solo para la lista y acota métodos y cabeceras', () => {
    const options = corsOptions(['https://app.vantia.co']);
    expect(options.origin).toEqual(['https://app.vantia.co']);
    expect(options.credentials).toBe(true);
    expect(options.methods).not.toContain('TRACE');
    expect(options.allowedHeaders).toEqual(['Authorization', 'Content-Type']);
    expect(options.maxAge).toBe(600);
  });
});

describe('cookieOriginGuard', () => {
  const guard = cookieOriginGuard(['https://app.vantia.co']);

  it('rechaza un POST de sesión desde otro origen', () => {
    const { res, nextCalled } = run(guard, {
      method: 'POST',
      path: '/api/auth/refresh',
      headers: { origin: 'https://malo.example' },
    });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(403);
    expect(res.body).toMatchObject({ status: 403, code: 'FORBIDDEN_ORIGIN' });
  });

  it('deja pasar el origen permitido, la ausencia de Origin y las demás rutas', () => {
    for (const req of [
      {
        method: 'POST',
        path: '/api/auth/logout',
        headers: { origin: 'https://app.vantia.co' },
      },
      { method: 'POST', path: '/api/auth/refresh', headers: {} },
      {
        method: 'POST',
        path: '/api/orders',
        headers: { origin: 'https://malo.example' },
      },
      {
        method: 'OPTIONS',
        path: '/api/auth/refresh',
        headers: { origin: 'https://malo.example' },
      },
    ]) {
      expect(run(guard, req as Partial<Request>).nextCalled).toBe(true);
    }
  });
});

describe('noStore', () => {
  it('marca la API como no almacenable, salvo la documentación', () => {
    expect(
      run(noStore, { path: '/api/orders' } as Partial<Request>).res.headers[
        'Cache-Control'
      ],
    ).toBe('no-store');
    expect(
      run(noStore, { path: '/api/docs' } as Partial<Request>).res.headers[
        'Cache-Control'
      ],
    ).toBeUndefined();
  });
});
