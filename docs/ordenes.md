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
| `GET /api/orders/:id` | Una orden con sus procedimientos (`404 ORDER_NOT_FOUND`) |

Crear órdenes a mano (#25), la autorización por procedimiento (#24), el cambio de área (#26) y la prioridad con fecha comprometida (#27) llegan en sus propios issues.
