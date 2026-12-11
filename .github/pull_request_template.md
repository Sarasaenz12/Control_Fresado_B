## Qué cambia y por qué
<!-- Una o dos frases. Enlaza el issue: «Closes #N» (en inglés para que GitHub lo cierre al mergear). -->

Closes #

## Lista de verificación
- [ ] `npm run verificar` pasa en local (lint, formato, tipos, arquitectura, build, cobertura).
- [ ] Hay pruebas de lo que cambia (la lógica de negocio va en `domain/` y se prueba sin base de datos).
- [ ] Respeta las reglas del dominio (`docs/dominio.md`): numeración sin reutilizar, todo movimiento auditado, lo no decidido no se inventa.
- [ ] Si cambió el esquema: hay migración nueva (`npm run prisma:migrate`).
- [ ] Si cambió la API: `npm run openapi` y `docs/openapi.json` actualizado.
- [ ] Sin datos reales (pacientes, clínicas, Excel o PDF de Camila) ni secretos en el código, seeds o commits.
- [ ] Un módulo solo importa de otro por su `index.ts` (`docs/arquitectura.md`).
