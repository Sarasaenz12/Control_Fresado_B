import { defineConfig, loadEnv } from 'vite';

// .env + variables del proceso; las e2e usan TEST_DATABASE_URL si existe (nunca la base de desarrollo por accidente).
const env = { ...loadEnv('test', process.cwd(), ''), ...process.env };

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: { DATABASE_URL: env.TEST_DATABASE_URL ?? env.DATABASE_URL ?? '' },
    // Las pruebas comparten una base de datos: se ejecutan una a una.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
