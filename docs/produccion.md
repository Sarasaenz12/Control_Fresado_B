# Producción: tablero y estados (M7)

**Una tarjeta por procedimiento** (decisión de Sara, 11-dic-2026: así un procedimiento pendiente de cotización o rechazado no avanza mientras los demás de su orden sí). Estados: **Recibida → En producción → Lista → Entregada**.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/production/board` | Camila y Edgar | Tablero agrupado por estado |
| `PUT /api/production/orders/:orderId/procedures/:procedureId/state` | Camila y Edgar | `{ state }` mueve un procedimiento |
| `POST /api/production/orders/:orderId/cancel` | Camila | `{ reason }` cancela la orden completa (204) |

> Las rutas van en inglés como el resto de la API (el issue decía `/api/produccion/tablero`).

## Tablero

- Respuesta: `{ RECEIVED: [...], IN_PRODUCTION: [...], READY: [...], DELIVERED: [...] }`. Cada tarjeta trae orden (número, cliente, área, prioridad, fecha de recepción), procedimiento (tipo, piezas, autorización) y `blocked`.
- **Orden de cada columna:** Prime primero; dentro de cada prioridad, la orden más antigua primero (luego número y tipo).
- Un procedimiento sin movimientos está en **Recibida** (no hay fila hasta que se mueve por primera vez).
- **Pendiente de cotización** se ve (`blocked: true`) pero **no se mueve**. **Rechazado** no sale en el tablero ni se mueve.
- **Orden entregada:** cuando todos sus trabajos (sin los rechazados) están en Entregada, la orden sale del tablero y pasa a «Por revisar» (`docs/ordenes.md`). Mientras falte alguno, los entregados siguen a la vista. Si Camila devuelve un trabajo a Lista, la orden vuelve al tablero.
- **Falta información:** cada tarjeta trae `missingInfo` (qué le falta a su orden, o `null`). Solo avisa: la tarjeta se mueve igual.
- **Orden cancelada:** sus tarjetas salen del tablero y no se mueven (`ORDER_CANCELLED`, 422). Sus estados se conservan: si Camila la reabre (`POST /api/orders/:id/reopen`), vuelven donde estaban.
- Este tablero es lo **único que ve Edgar** (`TECHNICIAN`); el resto de la API le responde 403.

## Técnico de cada orden

Decidido por Sara el 23-dic-2026. La orden **completa** va para un solo técnico (`Order.technicianId`).

- `GET /api/production/technicians` → técnicos activos. `PUT /api/production/orders/:orderId/technician` `{ technicianId }` → 204: asigna la orden o la pasa a otro. Los dos, Camila y Leidy.
- **Cada técnico ve y mueve solo sus órdenes** (`ORDER_OF_ANOTHER_TECHNICIAN`, 403). Camila y Leidy ven todas; cada tarjeta trae `technician: { id, name }` o `null`.
- **Con un solo técnico activo, la orden nace asignada a él**, a mano o desde la hoja. Con varios nace sin asignar y la reparte recepción. La migración dejó las órdenes que ya existían con el técnico activo.
- Al cambiar de técnico los trabajos siguen en el estado en que iban, y queda en la bitácora (`ORDER_TECHNICIAN_ASSIGNED`). No se permite si la orden ya se entregó completa (`ORDER_ALREADY_DELIVERED`), está cancelada, o el elegido no es un técnico activo (`TECHNICIAN_NOT_ACTIVE`).
- **Técnico desactivado:** sus órdenes salen sin asignar (`technician: null`). No se borra el dato: si se reactiva, vuelven a ser suyas.

## Mover

- Pendiente de cotización o rechazado: `PROCEDURE_NOT_AUTHORIZED` (422). Mismo estado: `STATE_UNCHANGED` (422).
- La base es el candado: con dos movimientos simultáneos desde el mismo estado solo uno se aplica (`PRODUCTION_STATE_CHANGED`, 409).
- Moverse **no toca el pago ni borra fresados**.

## Cancelar una orden

Decidido por Sara (grill del 22-dic-2026). La cancelación es de la **orden completa** y la inicia producción porque es dueño del estado de cada procedimiento:

- Solo Camila, con motivo (3 a 200 caracteres; `STATUS_NOTE_INVALID`, 422).
- **Con algún trabajo ya entregado no se cancela** (`ORDER_HAS_DELIVERIES`, 422): se rechazan los pendientes. Lo fresado sin entregar no lo impide; ese gasto de disco sigue en los reportes de discos, pero la orden no cuenta en la producción (ver `docs/reportes.md`).
- El motivo, el estado de la orden y el rastro en la auditoría los maneja el módulo de órdenes por su API pública (`OrderCancellation`); ver `docs/ordenes.md`.

## Quién puede mover qué (RF-041)

| | Edgar (`TECHNICIAN`) | Camila (`ADMIN`) |
|---|---|---|
| Entre Recibida, En producción y Lista (adelante y atrás) | sí, sin motivo | sí |
| Entregar (`DELIVERED`) | solo desde Lista (`DELIVERY_REQUIRES_READY`, 422) | desde cualquier estado |
| Reabrir una Entregada | **no** (`DELIVERED_REOPEN_ADMIN_ONLY`, 403): para él es final | sí, **con motivo obligatorio** (`REOPEN_REASON_REQUIRED`, 422) |

- El **motivo** (campo `reason`, 3 a 200 caracteres, espacios limpiados) es opcional en los demás cambios (por ejemplo, para explicar un retroceso). Si se escribe y no vale, se rechaza (`MOVE_REASON_INVALID`), no se ignora.
- **Todo cambio queda en el historial** (`ProductionChange`, solo se agrega): procedimiento, orden, de qué estado a cuál, quién, cuándo y el motivo. Se escribe **en la misma transacción** que el cambio de estado: no hay cambio sin rastro ni rastro sin cambio, y un movimiento rechazado no deja nada.
- Moverse no toca el pago ni borra fresados verificados.

## Historial diario (RF-043)

`GET /api/production/history?date=AAAA-MM-DD[&userId=<id>]` — **solo Camila**. Edgar solo ve el tablero (decisión de Sara, 11-dic-2026: no hay historial propio para él; sus cambios igual quedan registrados y Camila los consulta). El criterio original del issue («Edgar solo ve su propio historial») quedó sustituido.

- **El día es el de la zona horaria del laboratorio** (`LAB_TIMEZONE`, por defecto `America/Bogota`), no el de UTC: un cambio a las 21:30 en Bogotá es de ese día.
- `changes`: cada cambio de estado del día, en orden, con orden, tipo de trabajo, piezas, de→a, motivo y quién (id y nombre).
- `byState`: cambios y piezas que **llegaron a cada estado** ese día (lo producido: p. ej. lo que pasó a Lista). `reopened`: cuántas Entregadas se reabrieron.
- `userId` opcional filtra por quién hizo el cambio. Una fecha inválida da `HISTORY_DATE_INVALID` (422).

## Pendientes de confirmar

- Edgar entrega desde Lista (supuesto: «Entregada es final para Edgar» significa que puede llegar a ella pero no salir). Si la entrega la hace solo Camila, es un cambio en `findMoveProblem`.
- El tablero recorre todas las órdenes; sirve para el volumen de un laboratorio pequeño. Si crece, se acota por fecha de recepción.
