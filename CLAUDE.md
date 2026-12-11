@AGENTS.md

# Vantia — backend (Control_Fresado_B)

API del sistema de control de fresado de un laboratorio dental (Camila administra; Edgar fresa).
Stack: NestJS 12 (ESM) + Prisma 6 + PostgreSQL 16. Servidor autoritativo: transacciones y bloqueo de filas para el stock.

- Reglas del dominio y glosario: ver `docs/dominio.md` (resumen) y los issues del repo. Lo no decidido NO se inventa.
- Conversación y textos de UI en español; **código en inglés** (identificadores, nombres de archivos, modelos Prisma, códigos de error y campos de la API: `Disc`, `Order`, `NOT_FOUND`); **comentarios y documentación en español**; mensajes de error al usuario en español. Los términos del glosario de `CONTEXT.md` se traducen una sola vez (Disco→Disc, Orden→Order, Ingreso→Intake…) y se reutilizan.
- Nunca poner datos reales de pacientes, clínicas ni archivos de Camila (xlsx/csv/pdf) en el repo, en seeds ni en commits.
- Los números de disco no se reutilizan jamás, ni los de discos retirados ni los abandonados por corrección.
- Todo movimiento de disco, cambio de estado y corrección queda auditado.
