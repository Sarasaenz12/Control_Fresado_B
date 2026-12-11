# Calidad: qué revisa el CI y cómo activar SonarQube Cloud

Todo PR hacia `dev` o `main` debe pasar dos checks de GitHub Actions: **`verificar`** y **`seguridad`**. Localmente, `npm run verificar` corre lo mismo que `verificar` (salvo SonarQube).

## Qué comprueba cada uno

| Check | Paso | Falla si… |
|---|---|---|
| `verificar` | Esquema de Prisma + migraciones | el esquema no valida o una migración no aplica |
| | Deriva de esquema | `schema.prisma` cambió sin migración nueva |
| | `lint` (oxlint con tipos) | hay errores de lint |
| | `format:check` (Prettier) | hay código sin formatear (`npm run format`) |
| | `typecheck` (tsc) | hay errores de tipos |
| | `arquitectura` (dependency-cruiser) | un módulo rompe los límites (ver `arquitectura.md`) |
| | `build` | no compila |
| | `test:e2e` (Vitest + PostgreSQL) | falla una prueba de la API contra la base real |
| | Contrato OpenAPI | `docs/openapi.json` no coincide con el código (`npm run openapi`) |
| | `test:cov` (Vitest) | falla una prueba o la cobertura baja del mínimo (80 % líneas/funciones, 70 % ramas) |
| | SonarQube Cloud | la puerta de calidad no pasa |
| `seguridad` | `npm audit` (producción) | hay vulnerabilidades altas o críticas |
| | gitleaks | se subió un secreto o credencial |

Además, Dependabot abre PRs semanales de actualización de dependencias y de acciones.

## Activar SonarQube Cloud (una sola vez, lo hace Sara)

1. Entrar a <https://sonarcloud.io> con la cuenta de GitHub, crear/importar la organización y autorizar el repositorio `Control_Fresado_B`.
2. Importar el proyecto. En **Administration → Analysis Method** desactivar *Automatic Analysis* (el análisis lo hace el CI, para poder medir cobertura).
3. En **My Account → Security** generar un token.
4. En GitHub: *Settings → Secrets and variables → Actions → New repository secret* → nombre `SONAR_TOKEN`, valor el token.
5. Verificar que `sonar.organization` y `sonar.projectKey` de `sonar-project.properties` coinciden con los que muestra SonarQube Cloud; si no, cambiarlos.
6. En SonarQube Cloud, definir la puerta de calidad (la de por defecto, *Sonar way*, exige sobre el **código nuevo**: cobertura ≥ 80 %, duplicación ≤ 3 %, y calificación A en fiabilidad, seguridad y mantenibilidad).

Mientras `SONAR_TOKEN` no exista, el CI sigue pasando y muestra un aviso amarillo («SonarQube sin configurar»).

## Hacer que el CI sea obligatorio para mergear

En GitHub: *Settings → Branches → Add branch ruleset / protection rule* para `main` y `dev`:

- Require a pull request before merging.
- Require status checks to pass: marcar **`verificar`** y **`seguridad`**.
- Require branches to be up to date before merging.

Nota: las reglas de protección de rama en repos **privados** requieren un plan de pago de GitHub (Pro/Team). En el plan gratuito solo funcionan si el repo es público.

## Cuando suba el listón

La cobertura mínima está en `vitest.config.ts` (`thresholds`). Súbela cuando entre la lógica de `domain/` (la numeración de discos, discrepancias, estados y prioridad deberían tener 90 % o más).

## Qué cuenta para la cobertura

La cobertura unitaria excluye los **adaptadores sin lógica**: controladores HTTP (`*.controller.ts`) y repositorios Prisma (`infrastructure/prisma-*.ts`). Esos los cubren las pruebas e2e contra PostgreSQL real (`npm run test:e2e`, también en el CI). La lógica de negocio (`domain/`, `application/`) sí debe estar cubierta por pruebas unitarias.
