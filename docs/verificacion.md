# Verificación de fresados (M6)

Camila confirma, **por procedimiento y por disco**, cuántas piezas fresadas válidas salieron (RF-010). La unidad es la **pieza**, no el diente. Solo `ADMIN`.

| Ruta | Qué hace |
|---|---|
| `POST /api/orders/:orderId/procedures/:procedureId/verifications` | `{ discId, pieces }` confirma el fresado |
| `POST /api/orders/:orderId/procedures/:procedureId/milling` | `{ entries: [{ discId, pieces }], milledOn?, notes? }` confirma de una vez **todos los discos** con que se fresó |
| `GET /api/orders/:orderId/verifications` | Verificaciones de la orden, en el orden en que se confirmaron |

## Reglas

- **Enlaza por el id interno del disco** (`discId`), no por su número: el número se puede corregir y el fresado no se pierde.
- **Solo se verifica lo autorizado:** un procedimiento *pendiente de cotización* o *rechazado* no se verifica (`PROCEDURE_NOT_VERIFIABLE`, 422).
- **El disco debe haber salido a producción** (tener al menos un periodo de uso, aunque ya lo hayan devuelto): `DISC_NOT_DELIVERED`.
- **Un procedimiento se confirma una vez por disco** (`VERIFICATION_EXISTS`, 409): el doble clic no cuenta dos veces. Con varios discos para un mismo procedimiento hay una verificación por disco. La restricción única de la base es el candado ante peticiones simultáneas.
- **Varios discos a la vez** (25-dic-2026, como en el prototipo): se guardan todos o ninguno, y la discrepancia se mide con todos juntos. Un disco va una sola vez (`DISC_REPEATED`, 422). `milledOn` es el día real de fresado, opcional y nunca posterior a hoy en la hora del laboratorio (`MILLED_IN_FUTURE`, 422); `notes`, hasta 500 caracteres. Los reportes siguen contando por el día en que se verificó.
- `pieces`: entero de 1 a 999. Cuántas piezas se pidieron frente a cuántas se fresaron es la **discrepancia** (#33), no se bloquea aquí.

## Advertencia de área (no bloquea)

Un disco entregado para un área se puede usar en un trabajo de la otra (P9b). Al verificar, si el área del disco y el área de la orden no coinciden, la respuesta trae `areaWarning: true` y **queda guardada con la verificación**, junto con las dos áreas (`discArea`, `orderArea`), como rastro para la auditoría general (M8).

- **Los reportes cuentan por `orderArea`** (el área del cliente de la orden), nunca por la del disco.
- **Supuesto por confirmar con Sara:** hoy el disco no guarda «para qué área se pidió». El área del disco se **deduce de la serie**: `J` = clínica; `NUMERIC` y `PM` = laboratorio; un disco sin número no tiene área conocida y no genera advertencia. Si se decide guardar el área en la entrega, solo cambia `discAreaOf`.

## Discrepancias y estado de la orden (RF-011, RF-013)

`GET /api/orders/:orderId/verification-status` compara lo pedido con lo fresado **por procedimiento** y deriva el estado de la orden. Es un **cálculo en el momento** sobre las verificaciones actuales (lógica pura en `domain/discrepancies.ts`): no hay discrepancias guardadas que se desfasen; si se agrega la pieza que faltaba, la discrepancia desaparece sola.

Por procedimiento (`lines`): `requested`, `valid` (suma de los discos), `difference` (`valid − requested`) y `status`:

| `status` | Cuándo |
|---|---|
| `PENDING` | autorizado y sin ninguna verificación (no es discrepancia) |
| `VERIFIED` | las piezas válidas igualan las pedidas |
| `DISCREPANCY` | no igualan: `discrepancy` = `SHORTAGE` (faltan) o `EXCESS` (sobran) |
| `PENDING_QUOTE` / `REJECTED` | nunca generan discrepancia, aunque tengan verificaciones |

Estado de la orden (`status`): `NOT_REQUIRED` (todo rechazado) · `DISCREPANCIES` (algún procedimiento con discrepancia) · `COMPLETE` (todos los autorizados verificados y sin pendientes de cotización) · `PARTIAL` (alguno verificado, o todo verificado pero queda un pendiente de cotización: los demás avanzan) · `PENDING`.

`progress`: piezas pedidas (**sin contar los rechazados**, que no cuentan para el avance: la orden puede cerrarse sin ellos), piezas válidas, procedimientos verificados / autorizados y porcentaje. Los reprocesos (#34) no suman aquí.

## Reprocesos (RF-012)

Un **reproceso** es rehacer una pieza ya verificada. Solo Camila.

| Ruta | Qué hace |
|---|---|
| `POST /api/orders/:orderId/procedures/:procedureId/reprocesses` | `{ originalVerificationId, discId, pieces, reason }` |
| `POST /api/orders/:orderId/procedures/:procedureId/reprocess-milling` | `{ originalVerificationId, reason, entries: [{ discId, pieces }] }`: un reproceso hecho con **varios discos**, de una vez (todos o ninguno, sin repetir disco) |
| `GET /api/orders/:orderId/reprocesses` | Reprocesos de la orden, en el orden en que se registraron |

- **El motivo es obligatorio** (3 a 200 caracteres, se limpian los espacios): `REPROCESS_REASON_REQUIRED`.
- **Enlaza el fresado original** (`originalVerificationId`, del mismo procedimiento) y **no lo toca**: la verificación original sigue igual. El disco del reproceso puede ser otro; debe haber salido a producción.
- Solo sobre un procedimiento autorizado (como la verificación).
- **No cuenta dos veces:** el reproceso suma a las piezas físicas (`progress.physical`, `lines[].reprocessed`) y a la trazabilidad, **nunca** a las piezas válidas, así que ni la discrepancia ni el consolidado cambian.
- No hay edición ni borrado de reprocesos en esta versión (no hay DELETE en la API); un reproceso mal registrado se resolverá con la anulación de la auditoría general (M8).
