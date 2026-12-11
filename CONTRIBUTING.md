# Cómo trabajar en este repositorio

## Flujo

1. Toma un issue (los hitos M0…M10 ordenan el trabajo). Las piezas con la etiqueta `pendiente-camila` dependen de una confirmación: no se inventa.
2. Crea una rama desde `dev`: `feat/<tema>`, `fix/<tema>`, `chore/<tema>`, `docs/<tema>` o `refactor/<tema>`.
3. Haz commits pequeños con mensajes en inglés, en el formato `tipo: qué` (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`). Ej.: `feat(discs): sugerir el siguiente número consecutivo`.
4. Antes de subir: `npm run verificar`.
5. Abre el PR contra `dev` (nunca contra `main`); la plantilla trae la lista de verificación. Cierra el issue con `Closes #N` en la descripción.
6. El PR se mergea cuando `verificar` y `seguridad` están en verde. Se usa **merge commit** (no squash) para conservar el historial.
7. **Release:** `dev` pasa a `main` con un PR de release cuando un hito está completo y probado. `main` siempre es lo publicado.

## Reglas que no se negocian

- **Datos reales nunca:** ni de pacientes, ni de clínicas, ni los Excel/PDF de Camila, en el código, seeds, pruebas ni commits (`.gitignore` y gitleaks ayudan, pero la responsabilidad es de quien escribe).
- **Servidor autoritativo:** stock, numeración y estados se deciden en el backend, dentro de transacciones.
- **Números de disco** no se reutilizan jamás.
- **Todo movimiento queda auditado.**
- **Lo no decidido no se inventa:** se anota en el issue y se pregunta.
- Estructura y límites entre módulos: `docs/arquitectura.md`. Reglas del dominio: `docs/dominio.md`.

## Entorno local

Ver el README: `npm install`, `npm run db:up`, `npm run prisma:deploy`, `npm run start:dev`.
