# Discos y numeración por series

Un **disco** nace disponible cuando un ingreso lo crea (ver `inventario.md`). Antes de entregarlo a Edgar, Camila le asigna su **número**.

## Series (decisión de Sara, 11-dic-2026)

No hay un contador global: hay **un consecutivo por serie**, y Camila **elige la serie** al asignar.

| Serie | Se muestra | Qué es | Primer número |
|---|---|---|---|
| `NUMERIC` | `#228` | zirconio | 228 |
| `PM` | `PM10` | PMMA | 10 |
| `J` | `J01` | discos de la clínica, de cualquier material | 1 |

- El siguiente sugerido de una serie es el **mayor usado + 1** (sin bajar nunca del primero de la serie). «Usado» incluye a los **retirados**: un número no se reutiliza jamás.
- La unicidad es una **restricción de la base de datos** sobre `(serie, secuencia)`, no una lectura previa: dos asignaciones simultáneas del mismo número no pasan las dos (la segunda recibe `409 NUMBER_TAKEN`). Los discos nunca se borran, así que los retirados siguen ocupando su número.
- Los códigos históricos que no encajan en una serie llegan con #18 (campo aparte, fuera de los contadores); la corrección de números y los «números quemados», con #21.

## API (solo `ADMIN`)

| Endpoint | Qué hace |
|---|---|
| `GET /api/discs?status=&referenceId=&unnumbered=true` | Lista de discos |
| `GET /api/discs/:id` | Un disco |
| `GET /api/discs/next-number?series=NUMERIC\|PM\|J` | `{ series, sequence, number }` sugerido |
| `PUT /api/discs/:id/number` | `{ series, sequence }` asigna el número |

Vista de un disco (mínima): `{ id, number, status, referenceId, reference }`; `number` es `null` hasta que se asigna.

Reglas de la asignación: el disco debe existir (`404`), estar **disponible** (`422 DISC_NOT_AVAILABLE`) y **no tener número** (`409 DISC_ALREADY_NUMBERED`: cambiarlo es una corrección). `sequence` es un entero de 1 a 999 999 (`400` si no). La sugerencia no reserva nada: quien asigna primero se queda el número.
