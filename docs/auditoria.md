# Bitácora de auditoría (transversal)

Todo movimiento de disco, cambio de estado, cambio de área, corrección y acción administrativa deja una fila en una
bitácora **inmutable**: quién, qué, cuándo, antes/después y motivo. Es la respuesta única a «¿quién cambió esto y por
qué?», sin buscar en cada módulo.

## Cómo se escribe

- Cada repositorio llama `writeAudit(tx, …)` (API pública del módulo `audit`) **dentro de la misma transacción** que el
  cambio: o quedan el cambio y su rastro, o ninguno. Un cambio rechazado (conflicto, regla de negocio) no deja nada.
- **Quién** sale de la petición en curso (`AuditContext`, que fija un interceptor global tras autenticar): ningún módulo
  tiene que pasar el usuario por sus firmas. Sin petición (la sincronización de órdenes, la cola de la hoja) el autor es
  **nulo = el sistema**, y se muestra así, no como una persona.
- **Antes/después** guardan solo lo que cambia o identifica el registro. **Nunca** contraseñas ni sus hashes (de una
  contraseña solo queda `passwordChanged: true`).
- **Motivo** cuando la acción lo exige (corrección de número, reaperturas, reprocesos).

## Inmutabilidad

La base de datos rechaza `UPDATE` y `DELETE` sobre `AuditEntry` con un trigger (migración `audit_entries`), incluso desde
SQL a mano. La API no tiene rutas para escribir, editar ni borrar: solo `GET /api/audit`. La clave foránea al usuario es
`RESTRICT` y los usuarios nunca se borran (solo se desactivan).

## Qué se audita

| Entidad | Acciones |
|---|---|
| `Disc` | `DISC_NUMBER_ASSIGNED`, `DISC_NUMBER_CORRECTED` (con motivo), `DISC_HISTORICAL_CODE_SET`, `DISC_HISTORICAL_REGISTERED`, `DISC_DELIVERED`, `DISC_RETURNED` |
| `Intake` | `INTAKE_CREATED`, `INTAKE_ATTACHMENT_SET` |
| `CatalogItem`, `DiscReference` | `CATALOG_ITEM_CREATED/UPDATED`, `REFERENCE_CREATED/UPDATED` |
| `InventorySettings` | `GENERAL_MIN_STOCK_SET` |
| `Order` | `ORDER_CREATED`, `ORDER_AREA_CHANGED`, `ORDER_PAYMENT_SYNCED`, `ORDER_MISSING_INFO_MARKED`, `ORDER_MISSING_INFO_CLEARED`, `ORDER_CANCELLED`, `ORDER_REOPENED`, `ORDER_PAYMENT_RECORDED`, `ORDER_PAYMENT_VOIDED` (con motivo), `ORDER_PAYMENT_RECEIPT_SET`, `ORDER_INVOICE_ISSUED`, `ORDER_REQUEST_UPDATED` (qué cambió; **nunca** el paciente ni el texto), `ORDER_FILE_ADDED`, `ORDER_FILE_REMOVED` (con motivo) |
| `LabProfile` | `LAB_PROFILE_UPDATED`, `LAB_LOGO_CHANGED` |
| `OrderProcedure` | `ORDER_PROCEDURE_AUTHORIZATION_CHANGED`, `PRODUCTION_STATE_CHANGED` (con motivo al reabrir) |
| `OrderDocument` | `ORDER_DOCUMENT_ATTACHED`, `ORDER_DOCUMENT_LINKED` |
| `Product` | `PRODUCT_CREATED`, `PRODUCT_UPDATED`, `PRODUCT_VERSION_SAVED`, `PRODUCT_PRICE_CHANGED` (el historial de precios), `PRODUCT_PHOTO_CHANGED` |
| `Verification`, `Reprocess` | `VERIFICATION_CREATED`, `REPROCESS_CREATED` (con motivo) |
| `User` | `USER_CREATED`, `USER_UPDATED` |

Las tablas propias de cada módulo (`ProductionChange`, `AreaChange`, `BurnedNumber`…) siguen siendo su historial
detallado; la bitácora es el registro común y consultable. Una acción nueva se agrega a `AUDIT_ACTIONS` y llama
`writeAudit` en su transacción.

## API (solo `ADMIN`)

`GET /api/audit` — más recientes primero. Filtros: `actorId`, `action`, `entity`, `entityId`, `from` y `to`
(días `AAAA-MM-DD` **en la zona del laboratorio**, ambos inclusive), `limit` (1–200, por defecto 50) y `offset`.
Devuelve `{ items, total }`; cada ítem: `id`, `occurredAt`, `actorId`, `actorName` (nulo = sistema), `action`, `entity`,
`entityId`, `before`, `after`, `reason`. Fechas inválidas: `AUDIT_DATE_INVALID` / `AUDIT_RANGE_INVALID` (422).

## Pendiente

- Reversión y corrección de registros con motivo (#39), que usará estas mismas filas.
- No se audita aún: lecturas, inicios de sesión ni exportaciones; el desplazamiento de la cola a la hoja (`FormLogExport`)
  tiene su propio estado.
