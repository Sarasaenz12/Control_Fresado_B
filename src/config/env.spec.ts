import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'r'.repeat(32),
  };

  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(env.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TOKEN_TTL_SECONDS).toBe(604_800);
    expect(env.LAB_TIMEZONE).toBe('America/Bogota');
  });

  it('rejects a wildcard or malformed CORS_ORIGIN', () => {
    expect(() => validateEnv({ ...base, CORS_ORIGIN: '*' })).toThrow(
      /CORS_ORIGIN/,
    );
    expect(() =>
      validateEnv({ ...base, CORS_ORIGIN: 'https://app.vantia.co/ruta' }),
    ).toThrow(/CORS_ORIGIN/);
    expect(
      validateEnv({ ...base, CORS_ORIGIN: 'https://a.co,https://b.co' })
        .CORS_ORIGIN,
    ).toBe('https://a.co,https://b.co');
  });

  it('validates the laboratory time zone', () => {
    expect(validateEnv({ ...base, LAB_TIMEZONE: 'UTC' }).LAB_TIMEZONE).toBe(
      'UTC',
    );
    expect(() =>
      validateEnv({ ...base, LAB_TIMEZONE: 'Mars/Olympus' }),
    ).toThrow(/LAB_TIMEZONE/);
  });

  it('requires the token secrets and a minimum length for them', () => {
    const { JWT_ACCESS_SECRET: _omit, ...withoutSecret } = base;
    expect(() => validateEnv(withoutSecret)).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => validateEnv({ ...base, JWT_REFRESH_SECRET: 'corto' })).toThrow(
      /JWT_REFRESH_SECRET/,
    );
  });

  it('convierte PORT a número', () => {
    expect(validateEnv({ ...base, PORT: '4000' }).PORT).toBe(4000);
  });

  it('falla con mensaje claro si falta DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(
      /Configuración inválida: DATABASE_URL/,
    );
  });

  it('rechaza un NODE_ENV desconocido', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'otro' })).toThrow(
      /NODE_ENV/,
    );
  });
});
