# Órdenes

Una **orden** es el trabajo que llega al laboratorio: cliente, área, prioridad, estado de pago (solo informativo) y uno o más **procedimientos**. Solo Camila (`ADMIN`) consulta órdenes: Edgar ve únicamente el tablero de producción.

## Modelo

| Campo | Qué es |
|---|---|
| `number` | Número de la orden, único (5 dígitos con ceros: `00026`) |
| `client` | El cliente que la envía. **Sin datos de pacientes** |
| `area` | `LAB` (laboratorio) o `CLINIC` (clínica). Las importadas son laboratorio |
| `priority` | `NORMAL` (3 días) o `PRIME` (1 día hábil). Solo se refleja; precios fuera de V1 |
| `paymentStatus` | `PENDING`, `PARTIAL`, `PAID` o `null` (no informado). **Informativo: nunca autoriza ni bloquea** |
| `procedures[]` | `workType`, `pieces` (unidad = pieza, no diente) y `authorization` |

`authorization` de un procedimiento: `AUTHORIZED` (valor inicial: la orden llega siempre autorizada), `PENDING_QUOTE` (espera cotización; los demás procedimientos avanzan) o `REJECTED` (sale del conteo y de las discrepancias).

La respuesta añade dos datos calculados: `countablePieces` (piezas sin los rechazados) y `pendingQuote` (algún procedimiento espera cotización).

## API (solo `ADMIN`)

| Ruta | Qué hace |
|---|---|
| `GET /api/orders` | Lista, las más recientes primero. Filtros: `area`, `priority`, `authorization` (órdenes con algún procedimiento así), `number` y `client` (contienen el texto). Paginada: `limit` (1–200, por defecto 50) y `offset`. Responde `{ items, total }` |
| `POST /api/orders` | Crea una orden a mano (ver abajo) |
| `PUT /api/orders/:id/procedures/:procedureId/authorization` | `{ authorization }` decide la autorización de un procedimiento |
| `PUT /api/orders/:id/area` | `{ area }` cambia el área de la orden |
| `GET /api/orders/:id` | Una orden con sus procedimientos (`404 ORDER_NOT_FOUND`) |

El cambio de área y la autorización están abajo.

## Crear una orden a mano

`POST /api/orders` `{ number, client, area, priority?, procedures: [{ workType, pieces }] }` → `201` con la orden.

- **Área obligatoria y sin valor por defecto** (`LAB` o `CLINIC`): sin ella `400`. Las de clínica las crea Camila a mano.
- **Número de orden:** de 1 a 5 dígitos, se guarda con 5 y ceros (`26` → `00026`). Es **único**: `26` y `00026` son la misma orden (`409 ORDER_NUMBER_TAKEN`); si no es un número válido, `422 ORDER_NUMBER_INVALID`. Camila lo escribe como viene en la orden física o digital; el sistema no lo inventa.
- **Procedimientos:** al menos uno; cada uno con tipo de trabajo y piezas (≥ 1). Todos nacen **autorizados**.
- **Prioridad:** `NORMAL` si no se indica.
- **Atómica:** la orden y sus procedimientos se crean juntos o no se crea nada. Con dos peticiones simultáneas del mismo número gana una.
- El estado de pago queda sin informar (`null`).

## Autorización por procedimiento

`PUT /api/orders/:id/procedures/:procedureId/authorization` `{ authorization }` (solo `ADMIN`) → `200` con la orden.

- **Estados:** `AUTHORIZED` (valor inicial), `PENDING_QUOTE` (espera cotización) y `REJECTED`. Solo Camila los cambia; la marca puede venir del ticket de precios («A COTIZAR», llega con M5) o ponerla ella a mano.
- **Cada procedimiento es independiente:** con una corona autorizada y un puente pendiente, la corona avanza y el puente espera. Los demás procedimientos no se tocan.
- **Rechazado** sale del conteo (`countablePieces`) y, cuando existan, de las discrepancias y del avance; la orden puede cerrarse sin él.
- **Reversible, nada se borra:** de cualquier estado se puede pasar a otro (el mismo estado da `422 AUTHORIZATION_UNCHANGED`). Cambiar la marca no borra verificaciones (así un ticket tardío se aplica sin perder lo ya verificado).
- **Rastro:** cada cambio guarda de qué a qué, quién (el usuario autenticado, no un dato del cuerpo) y cuándo (`AuthorizationChange`), hasta que la auditoría general (M8) lo lea de ahí.
- **El estado de pago nunca interviene:** ni autoriza, ni bloquea, ni cambia con esto.
- **Atómico:** el cambio y su rastro van en una transacción; con dos decisiones simultáneas sobre el mismo procedimiento gana una (`409 AUTHORIZATION_CHANGED` la otra).

## Cambio de área

`PUT /api/orders/:id/area` `{ area }` (solo `ADMIN`) → `200` con la orden.

- Camila puede cambiar el área de **cualquier orden** (laboratorio ↔ clínica), «por si algo». Las importadas nacen como laboratorio.
- **Rastro** (`AreaChange`): valor anterior, nuevo, quién (el usuario autenticado, no un dato del cuerpo) y cuándo. 100 % de los cambios quedan registrados; se puede volver atrás y cada paso queda.
- **Los reportes cuentan por el área vigente** de la orden, no por el área del disco.
- Misma área → `422 AREA_UNCHANGED`. Atómico: el cambio y su rastro van juntos; con dos cambios simultáneos gana uno.

## Prioridad y fecha comprometida

Cada orden trae `dueDate` (`AAAA-MM-DD`), **calculada** a partir de `receivedAt` y la prioridad, así que si la prioridad cambia la fecha sigue siendo coherente:

| Prioridad | Plazo |
|---|---|
| `NORMAL` | 3 días hábiles |
| `PRIME` | 1 día hábil (el +30 % de precio está fuera de V1: solo se refleja la prioridad) |

- **Días hábiles = lunes a viernes.** Se cuentan desde el día de recepción: de viernes, Prime vence el lunes y Normal el miércoles; desde un sábado o domingo, «+1» es el lunes. Por ahora no hay festivos (decisión de Sara, 11-dic-2026); el cálculo recibe un calendario (`isBusinessDay`) para sumarlos después sin tocar el resto.
- **Supuesto a confirmar con Camila:** que los «3 días» de Normal también son hábiles (el issue pide «cálculo con días hábiles»).
- **El día de recepción se cuenta en la zona horaria del laboratorio** (`LAB_TIMEZONE`, por defecto `America/Bogota`): una orden recibida el jueves a las 22:00 de allá cuenta como jueves aunque en UTC ya sea viernes.
- El tablero que ordena por prioridad y fecha llega con producción (M7); aquí queda el cálculo.
