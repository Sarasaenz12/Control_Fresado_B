# Reversión y corrección de registros (RF-036)

Un registro mal hecho no se borra ni se edita: se **revierte** con un motivo obligatorio y se vuelve a registrar bien.
Solo `ADMIN` (Camila). El original queda con quién, cuándo y por qué se revirtió, y la bitácora (`docs/auditoria.md`)
guarda el rastro.

## Qué se revierte y cómo

| Registro                         | Cómo                                                                       | Rastro                                  |
| -------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| Verificación de un fresado       | `POST /api/orders/:orderId/verifications/:id/revert` `{ reason }`          | `VERIFICATION_REVERTED`                 |
| Reproceso                        | `POST /api/orders/:orderId/reprocesses/:id/revert` `{ reason }`            | `REPROCESS_REVERTED`                    |
| Número de disco                  | `PUT /api/discs/:id/number/correction` (M3): el número viejo queda quemado | `DISC_NUMBER_CORRECTED`                 |
| Estado de producción             | Camila reabre una entrega con motivo (M7)                                  | `PRODUCTION_STATE_CHANGED`              |
| Área de una orden                | `PUT /api/orders/:id/area` conserva el historial (M4)                      | `ORDER_AREA_CHANGED`                    |
| Autorización de un procedimiento | `PUT …/authorization` conserva el historial (M4)                           | `ORDER_PROCEDURE_AUTHORIZATION_CHANGED` |

Los tres últimos ya eran cambios con historial y motivo donde corresponde: su «reversión» es volver a cambiar.

## Reglas

- **Motivo** de 3 a 200 caracteres (`REVERT_REASON_REQUIRED`, 422).
- **Nada se borra**: la fila queda con `revertedAt`, `revertedById` y `revertReason` (las tres o ninguna: lo garantiza un
  `CHECK` en la base) y se sigue listando, marcada.
- **Lo revertido no cuenta**: ni en el estado de la orden (`verification-status`), ni en la salida a la hoja.
- **No se revierte dos veces** (`ALREADY_REVERTED`, 409) ni un registro de otra orden (404).
- **Corregir = revertir y registrar de nuevo.** La unicidad «un procedimiento se confirma una vez por disco» vale solo
  para lo **vigente** (índice parcial), así el mismo disco puede volver a confirmarse con las piezas correctas.
- **Una verificación con reprocesos vigentes no se revierte** (`VERIFICATION_HAS_REPROCESSES`, 422): primero los
  reprocesos. Un fresado revertido no admite reprocesos nuevos (`VERIFICATION_REVERTED`, 422).

## Límite conocido

Si la fila ya se envió a la hoja «Control de discos» antes de revertirla, **la hoja no se retracta sola**: el cambio se
corrige a mano allí. Lo que aún no se envió, ya no se envía.
