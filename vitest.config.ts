import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['src/**/*.ts'],
      // Arranque, cableado de Nest y puntos de entrada no aportan lógica que medir.
      exclude: [
        'src/**/*.spec.ts',
        'src/main.ts',
        'src/**/index.ts',
        'src/**/*.module.ts',
        'src/prisma/**',
        'src/app.setup.ts', // se prueba en e2e
        'src/openapi.ts',
        'src/scripts/**',
      ],
      // Umbral mínimo; sube a medida que entra la lógica de negocio (domain/ debería rondar 90 %+).
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
