# Verificación de fresados (M6)

Camila confirma, **por procedimiento y por disco**, cuántas piezas fresadas válidas salieron (RF-010). La unidad es la **pieza**, no el diente. Solo `ADMIN`.

| Ruta | Qué hace |
|---|---|
| `POST /api/orders/:orderId/procedures/:procedureId/verifications` | `{ discId, pieces }` confirma el fresado |
| `GET /api/orders/:orderId/verifications` | Verificaciones de la orden, en el orden en que se confirmaron |

## Reglas

- **Enlaza por el id interno del disco** (`discId`), no por su número: el número se puede corregir y el fresado no se pierde.
- **Solo se verifica lo autorizado:** un procedimiento *pendiente de cotización* o *rechazado* no se verifica (`PROCEDURE_NOT_VERIFIABLE`, 422).
- **El disco debe haber salido a producción** (tener al menos un periodo de uso, aunque ya lo hayan devuelto): `DISC_NOT_DELIVERED`.
- **Un procedimiento se confirma una vez por disco** (`VERIFICATION_EXISTS`, 409): el doble clic no cuenta dos veces. Con varios discos para un mismo procedimiento hay una verificación por disco. La restricción única de la base es el candado ante peticiones simultáneas.
- `pieces`: entero de 1 a 999. Cuántas piezas se pidieron frente a cuántas se fresaron es la **discrepancia** (#33), no se bloquea aquí.

## Advertencia de área (no bloquea)

Un disco entregado para un área se puede usar en un trabajo de la otra (P9b). Al verificar, si el área del disco y el área de la orden no coinciden, la respuesta trae `areaWarning: true` y **queda guardada con la verificación**, junto con las dos áreas (`discArea`, `orderArea`), como rastro para la auditoría general (M8).

- **Los reportes cuentan por `orderArea`** (el área del cliente de la orden), nunca por la del disco.
- **Supuesto por confirmar con Sara:** hoy el disco no guarda «para qué área se pidió». El área del disco se **deduce de la serie**: `J` = clínica; `NUMERIC` y `PM` = laboratorio; un disco sin número no tiene área conocida y no genera advertencia. Si se decide guardar el área en la entrega, solo cambia `discAreaOf`.
