import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, loadEnv } from 'vite';

// .env + variables del proceso; las e2e usan TEST_DATABASE_URL si existe (nunca la base de desarrollo por accidente).
const env = { ...loadEnv('test', process.cwd(), ''), ...process.env };

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: {
      DATABASE_URL: env.TEST_DATABASE_URL ?? env.DATABASE_URL ?? '',
      // Los adjuntos de las pruebas van a una carpeta temporal y con un límite chico para probar «demasiado grande».
      UPLOADS_DIR: join(tmpdir(), 'vantia-e2e-uploads'),
      MAX_UPLOAD_BYTES: '2048',
      ORDERS_SYNC_FROM: '2026-11-01',
      FORM_LOG_FROM: '2026-11-01',
      FORM_LOG_INTERVAL_SECONDS: '0',
      // Las e2e hacen muchas peticiones desde una sola IP: límites altos (security.e2e-spec.ts prueba los reales).
      RATE_LIMIT_PER_MINUTE: '100000',
      AUTH_RATE_LIMIT_PER_MINUTE: '100000',
    },
    // Las pruebas comparten una base de datos: se ejecutan una a una.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
