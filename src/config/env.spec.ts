import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db' };

  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGIN).toBe('http://localhost:5173');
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
