@AGENTS.md

# Vantia — backend (Control_Fresado_B)

API del sistema de control de fresado de un laboratorio dental (Camila administra; Edgar fresa).
Stack: NestJS 12 (ESM) + Prisma 6 + PostgreSQL 16. Servidor autoritativo: transacciones y bloqueo de filas para el stock.

- Reglas del dominio y glosario: ver `docs/dominio.md` (resumen) y los issues del repo. Lo no decidido NO se inventa.
- Conversación y textos de UI en español; identificadores de código en español para el dominio (Disco, Orden…) o inglés técnico, pero consistentes.
- Nunca poner datos reales de pacientes, clínicas ni archivos de Camila (xlsx/csv/pdf) en el repo, en seeds ni en commits.
- Los números de disco no se reutilizan jamás, ni los de discos retirados ni los abandonados por corrección.
- Todo movimiento de disco, cambio de estado y corrección queda auditado.
