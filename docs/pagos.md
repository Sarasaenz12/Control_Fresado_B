# Pagos: abonos y saldo

Decidido por Sara el 26-dic-2026. Lo llevan `ADMIN` (Camila) y `RECEPTION` (Leidy); el técnico no ve plata.

## Reglas

- **El pago nunca frena la producción.** Se espera el 50 %, pero si falta solo se avisa cuánto (`toHalf`).
- **Un abono** lleva valor, día en que pagó el cliente, forma (`CASH`, `TRANSFER`, `CARD`, `OTHER`), referencia opcional (Nequi, banco, número) y quién lo anotó. En `OTHER` la referencia es obligatoria: dice cómo pagó.
- **No se edita ni se borra:** se anula con motivo, sigue a la vista y deja de sumar.
- **El comprobante es opcional** (PDF, PNG o JPEG) y se puede subir después.
- **No se cobra de más:** un abono no pasa del saldo. Si hay trabajos sin cotizar o sin precio no hay tope, porque el total puede subir; por lo mismo, la orden no queda pagada hasta que todo tenga precio.
- **Por devolver** (`toReturn`): lo abonado de más si el total bajó después, o todo lo abonado si la orden se canceló. Al devolverlo, se anula el abono con ese motivo. Una orden cancelada no recibe abonos.

## Comprobantes del cliente

El cliente sube el comprobante desde «Mis pedidos» (28-dic-2026). **No es un abono:** espera hasta que Leidy o Camila lo revisan.

- **Sirve:** se anota el abono con `clientReceiptId`; el archivo pasa a ser el comprobante de ese abono, en la misma transacción.
- **No sirve:** se rechaza con un motivo, que es lo que lee el cliente.
- Cada uno se revisa una sola vez (`RECEIPT_ALREADY_REVIEWED`) y una orden tiene hasta 5 en espera (`TOO_MANY_RECEIPTS`). No se reciben en una orden cancelada o pagada.
- El grupo `TO_REVIEW` trae las órdenes con alguno en espera, también las canceladas.
- La bitácora dice que llegó uno, nunca el nombre del archivo: lo escribió el cliente y podría nombrar al paciente.

## El saldo se calcula

`orders/domain/order-balance.ts` (`balanceOf`) lo saca del precio de la orden y de sus abonos vigentes; no se guarda, así que sigue a cualquier cambio de precio. Estados: `PENDING` (nada), `PARTIAL` (algo) y `PAID` (todo).

**Órdenes del formulario:** mientras no tengan abonos en Vantia vale el estado que trae la hoja (`reported: true`). Con el primer abono manda Vantia. La lectura de la hoja sigue actualizando su propio dato y nunca toca los abonos. Vantia no escribe en la hoja.

## API

| Ruta | Qué hace |
|---|---|
| `GET /api/payments/counts` | Cuántas órdenes hay en cada grupo |
| `GET /api/payments/:group/orders` | Órdenes de `OWED` (pendientes y parciales), `PENDING`, `PARTIAL`, `PAID`, `REFUND` o `TO_REVIEW`, con los filtros de `GET /api/orders` |
| `GET /api/orders/:id/payments` | Abonos de la orden, también los anulados |
| `POST /api/orders/:id/payments` | Anota un abono |
| `POST /api/orders/:id/payments/:paymentId/void` | Lo anula, con motivo |
| `PUT` / `GET …/:paymentId/receipt` | Sube (o reemplaza) y descarga el comprobante |
| `GET /api/orders/:id/client-receipts` | Los que subió el cliente, también los revisados |
| `GET …/client-receipts/:receiptId/file` | Descarga uno en espera o rechazado |
| `POST …/client-receipts/:receiptId/reject` | No sirve, con motivo |

La orden (`GET /api/orders/:id`) trae `paymentStatus` ya calculado y `balance`.

Errores: `PAYMENT_TOO_HIGH`, `ORDER_ALREADY_PAID`, `PAYMENT_IN_FUTURE`, `PAYMENT_REFERENCE_REQUIRED`, `PAYMENT_REASON_INVALID`, `ORDER_CANCELLED` (422); `PAYMENTS_CHANGED`, `PAYMENT_ALREADY_VOIDED` (409); `PAYMENT_NOT_FOUND`, `RECEIPT_NOT_FOUND` (404).

Dos abonos a la vez no se pasan del saldo: al anotar se bloquea la fila de la orden y se vuelve a sumar lo abonado; si cambió, responde `PAYMENTS_CHANGED`.
