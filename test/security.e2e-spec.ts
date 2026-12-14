import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

/** Endurecimiento HTTP: cabeceras de seguridad y límite de peticiones (issue #45). */
describe('Security hardening (e2e)', () => {
  const saved = { ...process.env };
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    // Límites chicos solo para esta prueba (el resto de las e2e usan los de vitest.config.e2e.ts).
    process.env.RATE_LIMIT_PER_MINUTE = '40';
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '6';
    // Import dinámico: ConfigModule lee el entorno al cargar AppModule, así que las variables van antes.
    const { startE2eApp } = await import('./helpers/e2e-app.js');
    app = (await startE2eApp()).app;
  });

  afterAll(async () => {
    await app.close();
    process.env = saved;
  });

  it('manda cabeceras de seguridad y no revela el framework', async () => {
    const res = await api().get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('limita los intentos de sesión por IP y responde 429 con el formato de error', async () => {
    // Correos distintos: así no salta el bloqueo por cuenta (otra defensa) antes que el límite por IP.
    let n = 0;
    const attempt = () =>
      api()
        .post('/api/auth/login')
        .send({ email: `nadie${n++}@test.lab`, password: 'x-wrong-password' });
    let last = await attempt();
    for (let i = 0; i < 8 && last.status !== 429; i++) last = await attempt();
    expect(last.status).toBe(429);
    expect(last.body).toMatchObject({ status: 429, code: 'TOO_MANY_REQUESTS' });
  });

  it('CORS: responde solo al origen configurado, con credenciales', async () => {
    const allowed = await api()
      .options('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const denied = await api()
      .options('/api/auth/login')
      .set('Origin', 'https://malo.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rechaza renovar o cerrar sesión desde otro origen y no deja guardar las respuestas', async () => {
    const res = await api()
      .post('/api/auth/refresh')
      .set('Origin', 'https://malo.example')
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, code: 'FORBIDDEN_ORIGIN' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('el límite de sesión no afecta al resto de rutas', async () => {
    await api().get('/api/health').expect(200);
  });
});
