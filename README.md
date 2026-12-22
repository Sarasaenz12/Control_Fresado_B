# Control_Fresado_B — Backend de Vantia

[![CI](https://github.com/Sarasaenz12/Control_Fresado_B/actions/workflows/ci.yml/badge.svg)](https://github.com/Sarasaenz12/Control_Fresado_B/actions/workflows/ci.yml)

API del sistema de control de fresado de un laboratorio dental. NestJS 12 + Prisma 6 + PostgreSQL 16.

## Requisitos

- Node.js 22 o superior y npm
- Docker Desktop (para la base de datos local)

## Puesta en marcha

```bash
npm install                 # instala y genera el cliente de Prisma
cp .env.example .env        # cambia CAMBIAR por una contraseña tuya y rellena JWT_ACCESS_SECRET / JWT_REFRESH_SECRET (`openssl rand -hex 32`)
npm run db:up               # PostgreSQL local con Docker
npm run prisma:deploy       # aplica las migraciones
npm run prisma:seed         # (opcional) usuarios de demo ficticios
npm run start:dev           # http://localhost:3000/api/health
```

- Documentación interactiva de la API: http://localhost:3000/api/docs (no se monta en producción).
- La base de pruebas `vantia_test` se crea sola con un volumen nuevo. Si tu volumen ya existía:
  `docker compose exec db psql -U vantia -d vantia -c "CREATE DATABASE vantia_test"` y luego aplica las migraciones con
  `DATABASE_URL=<url de vantia_test> npx prisma migrate deploy`.

> `.npmrc` activa `legacy-peer-deps` por un fallo de npm 10 al resolver las dependencias de Vitest. Se puede quitar cuando se use npm 11.

## Despliegue

Imagen Docker de producción y guía en [`docs/despliegue.md`](docs/despliegue.md).

## Scripts

| Script                         | Qué hace                                                                  |
| ------------------------------ | ------------------------------------------------------------------------- |
| `npm run start:dev`            | Servidor con recarga                                                      |
| `npm run build` / `start:prod` | Compilar / ejecutar compilado                                             |
| `npm test`                     | Pruebas unitarias (Vitest)                                                |
| `npm run test:e2e`             | Pruebas e2e contra PostgreSQL (`TEST_DATABASE_URL`)                       |
| `npm run verificar`            | Lo mismo que el CI: lint, formato, tipos, arquitectura, build y cobertura |
| `npm run openapi`              | Regenera `docs/openapi.json` (contrato para el frontend)                  |
| `npm run prisma:seed`          | Usuarios de demo ficticios (contraseña por `SEED_PASSWORD` o generada)    |
| `npm run lint`                 | Lint (oxlint)                                                             |
| `npm run prisma:migrate`       | Crear/aplicar migración en desarrollo                                     |
| `npm run prisma:studio`        | Explorar la base                                                          |
| `npm run db:up` / `db:down`    | Levantar / apagar PostgreSQL local                                        |

## Endpoints

- `GET /api/health` — el proceso responde
- `GET /api/health/ready` — además, la base de datos contesta

## Documentación

- `CONTRIBUTING.md` — flujo de ramas, commits y PR, y las reglas que no se negocian
- `docs/openapi.json` — contrato de la API generado
- `docs/calidad.md` — qué revisa el CI y cómo activar SonarQube Cloud
- `docs/arquitectura.md` — carpetas, módulos y reglas de dependencias
- `docs/dominio.md` — reglas del dominio resumidas
- `docs/autenticacion.md` — sesión, tokens, bloqueo, roles y matriz de permisos
- `docs/usuarios.md` — administración de usuarios y sus reglas
- `docs/inventario.md` — catálogos, referencias, proveedores, ingresos, existencias, adjuntos e importación
- `docs/discos.md` — discos y numeración por series (`#`, `PM##`, `J##`)
- `docs/clientes.md` — lista de clientes: ficha, tipo, ReTHUS y su uso en las órdenes
- `docs/cuentas-clientes.md` — cuenta de los clientes en el catálogo: registro, entrada y separación del aplicativo
- `docs/productos.md` — catálogo de productos: versiones por público, precios, historial y foto
- `docs/ordenes.md` — órdenes y procedimientos: modelo, autorización, consulta con filtros
- `docs/verificacion.md` — verificación de fresados por disco y procedimiento, advertencia de área
- `docs/produccion.md` — tablero de producción, estados y movimientos
- [`docs/hoja-formulario.md`](docs/hoja-formulario.md): salida de los fresados verificados a la hoja «Control de discos».
- [`docs/auditoria.md`](docs/auditoria.md): bitácora de auditoría transversal e inmutable.
- [`docs/reversion.md`](docs/reversion.md): reversión y corrección de registros con motivo.
- [`docs/reportes.md`](docs/reportes.md): reportes (consolidado de piezas fresadas).
- Issues del repositorio — un hito por módulo
- Nunca subir datos reales (pacientes, clínicas, Excel o PDF de Camila): `.gitignore` los excluye.
