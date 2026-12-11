# Control_Fresado_B — Backend de Vantia

[![CI](https://github.com/Sarasaenz12/Control_Fresado_B/actions/workflows/ci.yml/badge.svg)](https://github.com/Sarasaenz12/Control_Fresado_B/actions/workflows/ci.yml)

API del sistema de control de fresado de un laboratorio dental. NestJS 12 + Prisma 6 + PostgreSQL 16.

## Requisitos

- Node.js 22 o superior y npm
- Docker Desktop (para la base de datos local)

## Puesta en marcha

```bash
npm install                 # instala y genera el cliente de Prisma
cp .env.example .env        # cambia CAMBIAR por una contraseña tuya (en las dos líneas)
npm run db:up               # PostgreSQL local con Docker
npm run prisma:deploy       # aplica las migraciones
npm run start:dev           # http://localhost:3000/api/health
```

> `.npmrc` activa `legacy-peer-deps` por un fallo de npm 10 al resolver las dependencias de Vitest. Se puede quitar cuando se use npm 11.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run start:dev` | Servidor con recarga |
| `npm run build` / `start:prod` | Compilar / ejecutar compilado |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run lint` | Lint (oxlint) |
| `npm run prisma:migrate` | Crear/aplicar migración en desarrollo |
| `npm run prisma:studio` | Explorar la base |
| `npm run db:up` / `db:down` | Levantar / apagar PostgreSQL local |

## Endpoints

- `GET /api/health` — el proceso responde
- `GET /api/health/ready` — además, la base de datos contesta

## Documentación

- `docs/calidad.md` — qué revisa el CI y cómo activar SonarQube Cloud
- `docs/arquitectura.md` — carpetas, módulos y reglas de dependencias
- `docs/dominio.md` — reglas del dominio resumidas
- Issues del repositorio — un hito por módulo
- Nunca subir datos reales (pacientes, clínicas, Excel o PDF de Camila): `.gitignore` los excluye.
