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
- Los **códigos históricos** que no encajan en una serie (`#191JG`, `122 PMMA`, `#053`…) van aparte (ver abajo); la corrección de números y los «números quemados», con #21.

## API (solo `ADMIN`)

| Endpoint | Qué hace |
|---|---|
| `GET /api/discs?status=&referenceId=&unnumbered=true` | Lista de discos |
| `GET /api/discs/:id` | Un disco |
| `GET /api/discs/next-number?series=NUMERIC\|PM\|J` | `{ series, sequence, number }` sugerido |
| `PUT /api/discs/:id/number` | `{ series, sequence }` asigna el número |
| `POST /api/discs/:id/delivery` | `{ recipientId }` entrega el disco a un técnico |
| `POST /api/discs/:id/return` | `{ endDate, outcome }` registra la devolución |
| `PUT /api/discs/:id/number/correction` | `{ series, sequence, reason }` corrige el número |
| `PUT /api/discs/:id/historical-code` | `{ code }` pone, cambia o quita (`null` o vacío) el código histórico |
| `POST /api/discs/historical` | Registra un disco que ya existía antes de Vantia (ver «Disco histórico») |

Vista de un disco (mínima): `{ id, number, historicalCode, status, referenceId, reference }`; `number` es `null` hasta que se asigna.

Reglas de la asignación: el disco debe existir (`404`), estar **disponible** (`422 DISC_NOT_AVAILABLE`) y **no tener número** (`409 DISC_ALREADY_NUMBERED`: cambiarlo es una corrección). `sequence` es un entero de 1 a 999 999 (`400` si no). La sugerencia no reserva nada: quien asigna primero se queda el número.

## Códigos históricos

Etiqueta antigua de un disco que no encaja en ninguna serie (`#191JG`, `122 PMMA`, `#053`, `175-A1`…). Se conserva para reconocer el disco físico y las órdenes viejas.

- Campo **aparte** del número (`historicalCode`): un disco puede tener número, código histórico, los dos o ninguno.
- **No participa en ningún contador:** ni la sugerencia ni la unicidad de las series lo miran. (Las etiquetas `PM01`–`PM09` sí son de la serie `PM` y se cargan como números de esa serie, no como históricos.)
- **Único:** `409 HISTORICAL_CODE_TAKEN` si otro disco ya lo tiene. Se guarda normalizado (sin espacios sobrantes, en mayúscula): `#191jg` y `#191JG` son el mismo código.
- Se puede quitar (`null`) o cambiar; no se toca en discos eliminados (`422 DISC_NOT_AVAILABLE`). Máximo 40 caracteres.

## Disco histórico, sin ingreso (Sara, 26-dic-2026)

`POST /api/discs/historical` `{ number | code, referenceId, area, status, deliveredOn?, endedOn?, notes? }` (solo `ADMIN`). Para los discos que ya estaban en la fresadora o retirados antes de usar Vantia.

- **No suma existencias:** nace `IN_USE` o `RETIRED`, nunca disponible. `intakeId` queda nulo: su compra no está documentada.
- **Número de una serie o código antiguo**, con la misma unicidad de siempre (`NUMBER_TAKEN`, `NUMBER_BURNED`, `HISTORICAL_CODE_TAKEN`). Un número mayor que el último de la serie adelanta la sugerencia.
- **Nada se inventa:** las fechas son opcionales. Lo que se sabe se guarda en `HistoricalDisc`, no en un `DiscUse` (que exige instante y personas), así que su uso anterior no entra en el reporte de tiempos de uso.
- Se verifica y se devuelve como cualquier otro; si no se conoce su entrega, la fecha final solo no puede ser futura.
- `GET /api/discs/:id/history` trae `intake: null` y `historical: { area, deliveredOn, endedOn, notes }`.

## Entrega de un disco

`POST /api/discs/:id/delivery` `{ recipientId }` (solo `ADMIN`) → `201 { discId, number, status: "IN_USE", recipient, deliveredAt }`.

- **Atómica:** en **una transacción** el disco pasa de `AVAILABLE` a `IN_USE` (el stock disponible baja y el «en uso» sube, porque el stock son los discos) y se abre un **periodo de uso** (`DiscUse`). Si algo falla no queda nada a medias.
- **Candado:** el cambio de estado es una actualización condicionada a que el disco siga disponible y numerado. Con dos entregas simultáneas del mismo disco, solo una lo logra (la otra recibe `409`/`422 DISC_NOT_AVAILABLE`) y queda un único periodo.
- **Quién, cuándo y a quién:** el periodo guarda quien entrega (siempre el usuario autenticado, no un dato del cuerpo), el instante y el destinatario. Es el rastro de la entrega hasta que exista el registro de auditoría general (M8).
- **Reglas:** el disco debe estar **disponible** (`422 DISC_NOT_AVAILABLE`) y **tener número** (`422 DISC_NOT_NUMBERED`: Camila lo asigna antes); el destinatario debe ser un **técnico activo** (`422 RECIPIENT_INVALID`).
- **Un disco puede tener varios periodos** (reutilizable): cada entrega abre uno nuevo; el cierre llega con la devolución (ver abajo).
- Edgar **no** consulta discos: solo ve el tablero de producción (decisión de Sara, 11-dic-2026).

## Devolución de un disco

`POST /api/discs/:id/return` `{ endDate, outcome }` (solo `ADMIN`) → `201 { discId, number, status, outcome, endDate }`.

- **Fecha final obligatoria** (`AAAA-MM-DD`; sin ella `400`). No puede ser anterior al día de la entrega (`422 END_DATE_BEFORE_DELIVERY`) ni posterior a hoy (`422 END_DATE_IN_FUTURE`).
  Los días son los de la zona horaria del laboratorio (`LAB_TIMEZONE`, por defecto `America/Bogota`), no los de UTC: un disco entregado a las 8 p. m. en Bogotá se puede devolver ese mismo día.
- **Resultado** que elige Camila:
  - `EXHAUSTED` («agotado, retirar») → el disco pasa a **retirado**: no vuelve a existencias y su número queda ocupado para siempre.
  - `REUSABLE` («reutilizable, volver a disponible») → vuelve a **disponible con el mismo número** (no se crea otro; el stock sube en uno). La siguiente entrega abre **otro periodo de uso**, así que un disco acumula varios ciclos.
- **Atómica:** una transacción cierra el periodo abierto (fecha final, resultado y quién lo registró) y cambia el estado. Con dos devoluciones simultáneas del mismo disco gana una (la otra recibe `409`/`422 DISC_NOT_IN_USE`) y nunca queda el estado cambiado sin cerrar el periodo.
- Solo se devuelve un disco **en uso** (`422 DISC_NOT_IN_USE`). **No se estima** cuánto material queda (fuera de V1).

## Corrección de un número y números quemados

`PUT /api/discs/:id/number/correction` `{ series, sequence, reason }` (solo `ADMIN`) → `200` con el disco.

- **Motivo obligatorio** (mínimo 3 caracteres; sin él `400`/`422 REASON_REQUIRED`).
- **Solo hacia un número libre:** no de otro disco (retirados incluidos, `409 NUMBER_TAKEN`) ni **quemado** (`409 NUMBER_BURNED`). Se puede cambiar también de serie. El mismo número se rechaza (`422 NUMBER_UNCHANGED`).
- **El número abandonado queda quemado:** se guarda en `BurnedNumber` con serie, secuencia, motivo, quién y cuándo. No se reutiliza jamás: ni por corrección, ni por asignación, y la **sugerencia** del siguiente número lo cuenta como usado (se deja el hueco).
- **Atómica y serializable:** quemar el viejo y mover el disco es una sola transacción; dos correcciones al mismo número solo dejan pasar una.
- **Los fresados siguen enlazados:** el disco conserva su id interno; se corrige aunque esté en uso o tenga periodos de uso. No aplica a discos sin número (se asignan) ni eliminados.
