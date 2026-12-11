/** Reglas de arquitectura del monolito modular. Ver docs/arquitectura.md */
module.exports = {
  forbidden: [
    {
      name: 'modulo-solo-por-api-publica',
      comment:
        'Un módulo solo puede importar de otro a través de su index.ts (API pública), nunca de sus carpetas internas.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/([^/]+)/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'dominio-puro',
      comment:
        'domain/ contiene reglas de negocio puras: sin Nest, sin Prisma, sin infraestructura ni otras capas.',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: {
        path: ['^src/modules/[^/]+/(application|infrastructure|dto)/', '^src/prisma/', '^src/common/'],
        // Excepciones explícitas: `Role` y el detector de tipo de archivo son núcleo común puro (sin dependencias).
        pathNot: '^src/common/(security/role|storage/file-type)\\.ts$',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'dominio-sin-frameworks',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^node_modules/(@nestjs|@prisma|prisma)/' },
    },
    {
      name: 'common-no-depende-de-modulos',
      comment: 'common/ es transversal y no conoce a los módulos de negocio.',
      severity: 'error',
      from: { path: '^src/common/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'sin-circulares',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '\\.spec\\.ts$' },
  },
};
