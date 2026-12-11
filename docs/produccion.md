# Producción: tablero y estados (M7)

**Una tarjeta por procedimiento** (decisión de Sara, 11-dic-2026: así un procedimiento pendiente de cotización o rechazado no avanza mientras los demás de su orden sí). Estados: **Recibida → En producción → Lista → Entregada**.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/production/board` | Camila y Edgar | Tablero agrupado por estado |
| `PUT /api/production/orders/:orderId/procedures/:procedureId/state` | Camila y Edgar | `{ state }` mueve un procedimiento |

> Las rutas van en inglés como el resto de la API (el issue decía `/api/produccion/tablero`).

## Tablero

- Respuesta: `{ RECEIVED: [...], IN_PRODUCTION: [...], READY: [...], DELIVERED: [...] }`. Cada tarjeta trae orden (número, cliente, área, prioridad, fecha de recepción), procedimiento (tipo, piezas, autorización) y `blocked`.
- **Orden de cada columna:** Prime primero; dentro de cada prioridad, la orden más antigua primero (luego número y tipo).
- Un procedimiento sin movimientos está en **Recibida** (no hay fila hasta que se mueve por primera vez).
- **Pendiente de cotización** se ve (`blocked: true`) pero **no se mueve**. **Rechazado** no sale en el tablero ni se mueve.
- Las tarjetas **Entregada** salen del tablero a los 7 días (siguen en el historial).
- Este tablero es lo **único que ve Edgar** (`TECHNICIAN`); el resto de la API le responde 403.

## Mover

- Pendiente de cotización o rechazado: `PROCEDURE_NOT_AUTHORIZED` (422). Mismo estado: `STATE_UNCHANGED` (422).
- La base es el candado: con dos movimientos simultáneos desde el mismo estado solo uno se aplica (`PRODUCTION_STATE_CHANGED`, 409).
- Moverse **no toca el pago ni borra fresados**.
- Las reglas de quién puede retroceder o reabrir (#36) y el historial (#37) vienen en los issues siguientes.

## Pendientes de confirmar

- El tablero recorre todas las órdenes; sirve para el volumen de un laboratorio pequeño. Si crece, se acota por fecha de recepción.
