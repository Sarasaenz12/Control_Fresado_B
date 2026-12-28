# Órdenes

Una **orden** es el trabajo que llega al laboratorio: cliente, área, prioridad, estado de pago (solo informativo) y uno o más **procedimientos**. Solo Camila (`ADMIN`) consulta órdenes: Edgar ve únicamente el tablero de producción.

## Modelo

| Campo | Qué es |
|---|---|
| `number` | Número de la orden, único: `00026` (antiguas y manuales) o con letra del tipo de cliente, `D001` / `T001` |
| `client` | El cliente que la envía. **Sin datos de pacientes** |
| `area` | `LAB` (laboratorio) o `CLINIC` (clínica). Las importadas son laboratorio |
| `priority` | `NORMAL` (3 días) o `PRIME` (1 día hábil). `PRIME` suma 30 % al precio (ver «Precio de la orden») |
| `paymentStatus` | `PENDING`, `PARTIAL` o `PAID`, según sus abonos o, si no hay, según el formulario. **Nunca autoriza ni bloquea** (ver `pagos.md`) |
| `balance` | Lo pagado, lo que falta, lo que falta para el 50 % y lo que habría que devolver |
| `procedures[]` | `workType`, `pieces` (unidad = pieza, no diente), `teeth`, `color` y `authorization` |
| `missingInfo` | Qué le falta a la orden («Falta información»); `null` = nada. Solo avisa |
| `cancellation` | `{ at, reason }` si está cancelada; `null` si no |

`teeth` (dientes, como los dice la orden: `22,23`, `11-22`) y `color` (`VITA B3`) son **opcionales**: vienen del resto técnico del Sheet (`(T1 · … · dientes 11-22 · color VITA B3)`, en cualquier orden) o los escribe Camila al crear la orden a mano. Si la orden no los dice quedan en `null`: **nunca se completan ni se adivinan**. Salen en la hoja de salida (#31).

`authorization` de un procedimiento: `AUTHORIZED` (valor inicial: la orden llega siempre autorizada), `PENDING_QUOTE` (espera cotización, pero avanza como los demás) o `REJECTED` (sale del conteo y de las discrepancias).

La respuesta añade dos datos calculados: `countablePieces` (piezas sin los rechazados) y `pendingQuote` (algún procedimiento espera cotización).

## Etapas: pendientes, por revisar e historial

Decidido por Sara (22-dic-2026). Módulo `order-tracking`, sin tablas propias: la etapa **se calcula** con lo que saben órdenes, producción y verificación.

| Etapa | Cuándo |
|---|---|
| `PENDING` | Falta entregar algún trabajo (los rechazados no cuentan; uno pendiente de cotización sí) |
| `REVIEW` | Todo está entregado y Camila debe asociar el disco: faltan piezas válidas con disco |
| `CLOSED` | Cada pieza tiene su disco, o la orden se canceló o se rechazó completa. Solo está en el historial |

- `GET /api/order-stages` → `{ PENDING, REVIEW }`, cuántas hay.
- `GET /api/order-stages/:stage/orders` → las de esa etapa, con los filtros y la paginación de `GET /api/orders` (que es el **historial**: todas).
- `GET /api/order-stages/orders/:id` → etapa de una orden y, por trabajo, si se entregó y cuántas piezas tienen disco.
- Si se devuelve un trabajo a producción o se revierte un fresado, la orden vuelve sola a la etapa que le toca. Solo `ADMIN`.

## API (solo `ADMIN`)

| Ruta | Qué hace |
|---|---|
| `GET /api/orders` | Lista, las más recientes primero. Filtros: `area`, `priority`, `authorization` (órdenes con algún procedimiento así), `number` y `client` (contienen el texto). Paginada: `limit` (1–200, por defecto 50) y `offset`. Responde `{ items, total }` |
| `POST /api/orders` | Crea una orden a mano (ver abajo) |
| `PUT /api/orders/:id/procedures/:procedureId/authorization` | `{ authorization }` decide la autorización de un procedimiento |
| `PUT /api/orders/:id/area` | `{ area }` cambia el área de la orden |
| `PUT /api/orders/:id/missing-info` | `{ note }` marca o actualiza qué le falta a la orden («Falta información») |
| `DELETE /api/orders/:id/missing-info` | Quita «Falta información» |
| `POST /api/orders/:id/reopen` | `{ note }` reabre una orden cancelada, con motivo |
| `POST /api/orders/sync` | Sincroniza las órdenes nuevas desde el Sheet (ver abajo) |
| `GET /api/orders/:id` | Una orden con sus procedimientos (`404 ORDER_NOT_FOUND`) |

El cambio de área y la autorización están abajo.

## Crear una orden a mano

`POST /api/orders` `{ number, clientId, area, priority?, procedures: [{ workType, pieces }] }` → `201` con la orden. `workType` admite hasta 120 caracteres, como el nombre de un producto: la pantalla los ofrece del catálogo del cliente (doctor o técnico), y también se puede escribir otro.

- **Área obligatoria y sin valor por defecto** (`LAB` o `CLINIC`): sin ella `400`. Las de clínica las crea Camila a mano.
- **Número de orden:** de 1 a 5 dígitos, se guarda con 5 y ceros (`26` → `00026`). Es **único**: `26` y `00026` son la misma orden (`409 ORDER_NUMBER_TAKEN`); si no es un número válido, `422 ORDER_NUMBER_INVALID`. Camila lo escribe como viene en la orden física o digital; el sistema no lo inventa.
- **Números con letra (`D001`, `T001`):** los asigna el Apps Script de pedidos según el tipo de cliente (`D` doctor, `T` técnico-cliente; decidido por Sara el 21-dic-2026, grill del 22-dic). Se guardan en mayúscula con al menos 3 dígitos, como los imprime el script (`D1000` pasado el 999). Las formas escritas a mano son la misma orden: `d1`, `D-001`, `D 0001`, `N° D1` → `D001`. `D001` y `00001` son órdenes distintas. **Mientras siga vivo el Google Form, una orden manual no puede llevar letra** (`422 ORDER_NUMBER_RESERVED`): el contador del script no conoce las órdenes de Vantia y podría repetir el número. La búsqueda por número no distingue mayúsculas.
- **Procedimientos:** al menos uno; cada uno con tipo de trabajo y piezas (≥ 1). Nacen **autorizados**, salvo los que hay que cotizar, que esperan (ver «Cotizaciones»).
- **Cliente:** `clientId` de la lista de clientes (`clientes.md`), o `client` con el nombre escrito; exactamente uno (`400` si van los dos o ninguno). La orden copia el nombre de la ficha y lo conserva aunque la ficha cambie. Un cliente apagado no se puede elegir (`422 CLIENT_INACTIVE`). Las órdenes viejas y las del Sheet tienen `clientId: null`.
- **Prioridad:** `NORMAL` si no se indica.
- **Atómica:** la orden y sus procedimientos se crean juntos o no se crea nada. Con dos peticiones simultáneas del mismo número gana una.
- El estado de pago nace `PENDING`: todavía no hay abonos.

## Autorización por procedimiento

`PUT /api/orders/:id/client` `{ clientId }` (solo `ADMIN`) → `200`: une la orden con la ficha de un cliente activo, o la corrige; queda en la bitácora (`ORDER_CLIENT_CHANGED`). El nombre escrito se conserva; si venía de otra ficha, pasa al de la nueva. `422 CLIENT_UNCHANGED` si ya era de él.

`GET /api/orders?clientId=…&from=AAAA-MM-DD&to=AAAA-MM-DD` lista las órdenes de un cliente; `from` y `to` son días de recepción en hora del laboratorio, los dos incluidos, y sirven también sin `clientId`.

`PUT /api/orders/:id/procedures/:procedureId/authorization` `{ authorization }` (solo `ADMIN`) → `200` con la orden.

- **Estados:** `AUTHORIZED` (valor inicial), `PENDING_QUOTE` (espera cotización) y `REJECTED`. Solo Camila los cambia; la marca puede venir del ticket de precios («A COTIZAR», llega con M5) o ponerla ella a mano.
- **Cada procedimiento es independiente:** con una corona autorizada y un puente pendiente, la corona avanza y el puente espera. Los demás procedimientos no se tocan.
- **Rechazado** sale del conteo (`countablePieces`) y, cuando existan, de las discrepancias y del avance; la orden puede cerrarse sin él.
- **Reversible, nada se borra:** de cualquier estado se puede pasar a otro (el mismo estado da `422 AUTHORIZATION_UNCHANGED`). La excepción es un trabajo por cotizar: no se autoriza a mano, se responde su cotización (`422 QUOTE_NOT_ANSWERED`). Cambiar la marca no borra verificaciones (así un ticket tardío se aplica sin perder lo ya verificado).
- **Rastro:** cada cambio guarda de qué a qué, quién (el usuario autenticado, no un dato del cuerpo) y cuándo (`AuthorizationChange`), hasta que la auditoría general (M8) lo lea de ahí.
- **El estado de pago nunca interviene:** ni autoriza, ni bloquea, ni cambia con esto.
- **Atómico:** el cambio y su rastro van en una transacción; con dos decisiones simultáneas sobre el mismo procedimiento gana una (`409 AUTHORIZATION_CHANGED` la otra).

## Cambio de área

`PUT /api/orders/:id/area` `{ area }` (solo `ADMIN`) → `200` con la orden.

- Camila puede cambiar el área de **cualquier orden** (laboratorio ↔ clínica), «por si algo». Las importadas nacen como laboratorio.
- **Rastro** (`AreaChange`): valor anterior, nuevo, quién (el usuario autenticado, no un dato del cuerpo) y cuándo. 100 % de los cambios quedan registrados; se puede volver atrás y cada paso queda.
- **Los reportes cuentan por el área vigente** de la orden, no por el área del disco.
- Misma área → `422 AREA_UNCHANGED`. Atómico: el cambio y su rastro van juntos; con dos cambios simultáneos gana uno.

## Estados de la orden: «Falta información» y «Cancelada»

Decididos por Sara (grill del 22-dic-2026). Son de la **orden completa**, aparte del estado de producción de cada procedimiento. Solo administración (Camila) los marca; recepción (Leidy) se sumará cuando exista ese rol.

- **Falta información** (`missingInfo`): Camila escribe qué falta (3 a 200 caracteres, espacios colapsados; `422 STATUS_NOTE_INVALID` si no). Se puede actualizar y quitar (`422 MISSING_INFO_NOT_SET` si no había). **Solo avisa: no bloquea ningún movimiento.** No se marca en una orden cancelada (`422 ORDER_CANCELLED`).
- **Cancelada** (`cancellation`: instante y motivo; en la base `cancelledAt`, `cancelReason`, `cancelledById`): motivo obligatorio; conserva su número, que no se reutiliza. Se reabre con motivo (`422 ORDER_NOT_CANCELLED` si no estaba cancelada). **La cancelación la inicia producción**, que es dueño del estado de cada procedimiento y verifica antes que no haya nada entregado (una orden con algo entregado no se cancela: se rechazan los pendientes); por eso este módulo no expone `cancel` como endpoint propio.
- Cada cambio deja su rastro en la auditoría (`ORDER_MISSING_INFO_MARKED`, `ORDER_MISSING_INFO_CLEARED`, `ORDER_CANCELLED`, `ORDER_REOPENED`) con quién, cuándo y el texto. Dos cambios simultáneos: uno gana, el otro recibe `409 ORDER_STATUS_CHANGED`.
- **La sincronización del Sheet nunca toca estos estados**: solo actualiza el estado de pago.

## Prioridad y fecha comprometida

Cada orden trae `dueDate` (`AAAA-MM-DD`), **calculada** a partir de `receivedAt` y la prioridad, así que si la prioridad cambia la fecha sigue siendo coherente:

| Prioridad | Plazo |
|---|---|
| `NORMAL` | 3 días hábiles |
| `PRIME` | 1 día hábil (y +30 % en el precio) |

- **Días hábiles = lunes a viernes.** Se cuentan desde el día de recepción: de viernes, Prime vence el lunes y Normal el miércoles; desde un sábado o domingo, «+1» es el lunes. Por ahora no hay festivos (decisión de Sara, 11-dic-2026); el cálculo recibe un calendario (`isBusinessDay`) para sumarlos después sin tocar el resto.
- **Supuesto a confirmar con Camila:** que los «3 días» de Normal también son hábiles (el issue pide «cálculo con días hábiles»).
- **El día de recepción se cuenta en la zona horaria del laboratorio** (`LAB_TIMEZONE`, por defecto `America/Bogota`): una orden recibida el jueves a las 22:00 de allá cuenta como jueves aunque en UTC ya sea viernes.
- El tablero que ordena por prioridad y fecha llega con producción (M7); aquí queda el cálculo.

## Precio de la orden

Cada orden trae `pricing` (`subtotal`, `prime`, `discount`, `total`, `toQuote`, `unpriced`) y cada trabajo `price` (`status`, `units`, `unitPrice`, `amount`), en pesos enteros. Lo ven `ADMIN` y `RECEPTION`; el técnico del laboratorio no recibe precios en ninguna respuesta. Las reglas están en `orders/domain/order-price.ts`.

- **De dónde sale:** de la lista del cliente (doctor o técnico-cliente) en el catálogo, por el nombre del producto encendido, el día en que se pide. Queda guardado en el trabajo: cambiar el catálogo no toca las órdenes hechas. Sin ficha de cliente decide la letra del número (`D`/`T`); sin letra, el trabajo queda sin precio.
- **Cantidad:** una unidad por cada diente distinto escrito; si la orden no los dice, las piezas. Un rango no se completa: «11-13» son 2, igual que en el script. `PUT /api/orders/:id/procedures/:procedureId/units` la corrige (`null` = volver a la calculada); el precio no se cambia.
- **Trabajo sin precio** (`NO_PRICE`, Sara 26-dic-2026): `PUT /api/orders/:id/procedures/:procedureId/price` `{ unitPrice }`, `ADMIN` y `RECEPTION`, se lo pone una sola vez: el del catálogo de hoy, que propone la pantalla, o el que se cobró. Con precio ya puesto o por cotizar responde `PRICE_ALREADY_SET` (422).
- **`status`:** `PRICED`; `TO_QUOTE` = no está en el catálogo, no tiene precio fijo o Camila lo dejó pendiente de cotización; `NO_PRICE` = no hay precio registrado (órdenes anteriores). Los dos últimos no suman. Lo que hay que cotizar espera su respuesta (ver «Cotizaciones»).
- **Total** = trabajos (sin los rechazados) + 30 % si es Prime − descuento; nunca baja de cero.
- **Descuento:** `PUT /api/orders/:id/discount` `{ amount, reason }` y `DELETE`, solo `ADMIN`. No puede pasar del valor de la orden.
- **Al editar un trabajo:** cambiar dientes, piezas o color conserva el precio (y con otros dientes o piezas se vuelve a calcular la cantidad); cambiar el producto toma el precio de ese día.
- **Órdenes de la hoja:** conservan el precio y la cantidad que cobró el script. Una edición hecha en Vantia no llega a la hoja.
- **Unir la orden con otro cliente no recalcula precios**, aunque sea del otro tipo.
- **Bitácora:** `ORDER_UNITS_CHANGED`, `ORDER_PRICE_SET` y `ORDER_DISCOUNT_CHANGED` (con motivo); al agregar o cambiar un trabajo queda también su `unitPrice`.

## Cotizaciones

Decididas por Sara el 25-dic-2026. Las llevan `ADMIN` y `RECEPTION`; el técnico solo ve que el trabajo está por cotizar. Las reglas están en `orders/domain/quote.ts`; las rutas, en `order-tracking`, que sabe si el trabajo ya se empezó.

Cada trabajo trae `quote`: `NEEDS_VALUE` (falta el valor), `AWAITING_ANSWER` (falta la respuesta), `ACCEPTED` o `null` (no se cotiza o se rechazó).

| Ruta | Qué hace |
|---|---|
| `PUT /api/orders/:id/procedures/:procedureId/quote` `{ unitPrice, reason? }` | Escribe o corrige el valor **por unidad**, sin Prime |
| `POST …/quote/answer` `{ answer, reason? }` | `ACCEPTED` o `REJECTED` (lo dijo el cliente) o `APPROVED` (VANTIA la aprueba sin preguntarle, con motivo) |
| `GET /api/orders?quote=WAITING` | Órdenes no canceladas con algo que espera valor o respuesta; sirve también en las etapas |

- **No frena el fresado** (Sara, 25-dic-2026; cambia la regla anterior): un trabajo fuera del catálogo o sin precio fijo nace `PENDING_QUOTE`, y aun así avanza en producción y se verifica. Lo que espera es el precio. Lo mismo al agregarlo, al cambiar a ese producto o al llegar de la hoja.
- **Aceptada o aprobada:** queda autorizado y se suma al total. **No aceptada:** queda rechazado y no se cobra. Es el único rechazo que puede hacer recepción.
- **Cambiar el valor:** libre antes de la respuesta; después pide motivo (`422 QUOTE_REASON_REQUIRED`) y vuelve a esperar. Si el trabajo ya se empezó conserva su autorización, con el aviso de que falta la respuesta.
- **Lo empezado no se rechaza por aquí** (`422 QUOTE_ALREADY_STARTED`): se cambia el valor o Camila lo rechaza desde la orden.
- **Órdenes de la hoja:** se cotizan en el script, que es el que manda el correo. La sincronización no trae la respuesta: se anota aquí a mano.
- **Vantia no le escribe al cliente** en esta etapa.
- **Bitácora:** `ORDER_QUOTE_VALUED` (valor anterior y nuevo) y `ORDER_QUOTE_ANSWERED` (respuesta), con motivo si lo hubo.

## Sincronización desde Google Sheets

`POST /api/orders/sync` (solo `ADMIN`) → `200 { created, updated, unchanged, beforeCutoff, skipped: [{ number, reason }] }`.

Lee la pestaña **«Órdenes»** del Sheet (la del formulario y los pagos; las demás —«Pagos», «Cotizaciones», «Bitácora»— no se tocan) y crea en Vantia las órdenes nuevas.

- **Columnas** (se buscan por nombre de encabezado, sin importar mayúsculas, acentos ni el orden): `N° orden`, `Fecha` (`dd/mm/aaaa hh:mm`, hora del laboratorio), `Prioridad` (`Normal` / `⚡ PRIME`), `Estado de pago` (`Pendiente` / `Pago parcial` / `Pagada`), `Nombre del doctor / responsable` y `Detalle de la orden` (una línea por procedimiento: `2 x Carilla … — $ total` o `— a cotizar`). El precio por unidad es el total de la línea entre su cantidad; si no se reparte exacto, el trabajo queda «Sin precio» (no se redondea). Si falta una columna obligatoria responde `422 SHEET_HEADERS_MISSING` con la lista.
- **Fecha de corte** (`ORDERS_SYNC_FROM`, `AAAA-MM-DD`, hora del laboratorio): solo se importan órdenes de ese día en adelante. Sin ella `422 SYNC_NOT_CONFIGURED`. **Se importan sin importar el estado de pago**; el área es siempre laboratorio.
- **Cliente:** al crear la orden se une a la ficha del cliente activo que se llama igual (sin contar tildes, mayúsculas ni «Dr./Dra.») y cuyo tipo coincide con la letra (`D` doctor, `T` técnico-cliente). Si no hay ninguno o hay varios, **no se adivina**: queda con el nombre escrito y Camila la une con `PUT /api/orders/:id/client`.
- **Trabajo sin cantidad** (`Por definir: Apoyos …`): la orden entra con los demás trabajos y ese queda escrito en las observaciones («Por definir (sin cantidad): …»). No se le inventa una cantidad; si la orden no trae nada más, se salta.
- **Lo que pide el cliente** (columnas opcionales): paciente, observaciones, medio de pago y enlaces de archivos. Se escriben **una sola vez**, también en las órdenes que ya existían; lo que haya en Vantia no se pisa. Ver «Lo que pide el cliente».
- **Idempotente por número de orden:** correr la sincronización otra vez no duplica nada, así que **reintentar tras cualquier fallo es seguro** (Google caído → `502 SHEET_UNAVAILABLE`, sin escribir nada). Un fallo al guardar una orden no detiene las demás: queda en `skipped` (`SAVE_FAILED`) y la siguiente corrida la completa.
- **Reenviar una orden existente la actualiza** solo en el **estado de pago** (el Sheet es su fuente). El área, la autorización y los procedimientos son de Camila y **no se pisan**.
- **Lo inventado nunca entra:** una fila que no se entiende (número ausente o inválido, fecha, prioridad o pago desconocidos, sin cliente, detalle ilegible) **se salta con su motivo** en `skipped`; nunca se completa ni se adivina. La cola de revisión persistente y la columna «A cotizar» llegan con #30.
- **Credenciales solo por variables de entorno** (nunca en el repo): `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_PRIVATE_KEY` (cuenta de servicio con acceso **de solo lectura**; hay que compartirle el Sheet), y opcional `ORDERS_SHEET_TAB` (por defecto `Órdenes`). Sin ellas, la sincronización avisa qué falta.
- Hoy se dispara a mano con el endpoint; programarla cada cierto tiempo es un paso aparte.

## Lo que pide el cliente: observaciones, medio de pago, paciente y archivos

Decidido por Sara el 26-dic-2026. Va en tablas aparte (`OrderRequest`, `OrderFile`) para que los datos del paciente, que son de salud, no viajen con cada consulta de órdenes. Las reglas están en `orders/domain/order-request.ts`.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/orders/:id/request` | `ADMIN`, `RECEPTION` | Observaciones, medio de pago, paciente y quién declaró la autorización |
| `PUT /api/orders/:id/request` `{ observations, paymentMethod, patient, consent }` | `ADMIN`, `RECEPTION` | Lo reemplaza completo |
| `GET /api/orders/:id/brief` | los tres | Observaciones y archivos; el técnico, solo de **sus** órdenes (`404` en las demás) |
| `POST /api/orders/:id/files` (campo `file`) | `ADMIN`, `RECEPTION` | Sube un archivo |
| `GET /api/orders/:id/files/:fileId/file` | los tres | Lo descarga |
| `POST /api/orders/:id/files/:fileId/remove` `{ reason }` | `ADMIN`, `RECEPTION` | Lo quita |

- **Paciente:** nombre e identificación, opcionales. Escribirlo o cambiarlo exige `consent: true`, que el doctor confirmó tener su autorización (`422 PATIENT_CONSENT_REQUIRED`); queda quién lo declaró y cuándo. El que llega de la hoja no trae esa declaración (`consent: null`).
- **Nunca sale** en el tablero, los papeles, los reportes, el Excel ni la bitácora, que solo dice que cambió.
- **El técnico no ve quién es:** el archivo le llega como «Archivo 1» y se descarga como `D001-archivo-1.stl`. Los enlaces abren Drive, donde sí se ve el nombre original, igual que con el script.
- **Medio de pago:** `TRANSFER` o `CASH`, lo que eligió el cliente al pedir. No es un abono.
- **Archivos:** STL, PLY, OBJ, ZIP, PDF y fotos (JPG, PNG, WEBP, HEIC), hasta `MAX_ORDER_FILE_BYTES` cada uno (100 MB) y 20 por orden (`409 ORDER_FILES_FULL`). Un STL cortado a mitad de subida se rechaza (`422 ORDER_FILE_DAMAGED`). Viven en `UPLOADS_DIR/order-files` y siempre salen como descarga.
- **Quitar un archivo lo borra de verdad**, con su nombre; quedan el motivo en la bitácora y su número, que no se repite. De un enlace solo se borra el enlace: el archivo sigue en Drive. Se puede también en una orden cancelada.
- **Si hay un proxy delante** (nginx, Cloudflare), debe dejar pasar ese tamaño.

## PDF de la orden y ticket de precios

Cada orden puede tener **un PDF de orden de trabajo** (`WORK_ORDER`) y **un ticket de precios** (`PRICE_TICKET`). Solo Camila (`ADMIN`).

| Ruta | Qué hace |
|---|---|
| `POST /api/order-documents` | Sube un PDF (multipart: campo `file` y campo `kind`) |
| `GET /api/order-documents/pending` | Cola de revisión: PDF sin asociar, con el motivo |
| `PUT /api/order-documents/:id/order` | `{ number }` asocia un pendiente a la orden con ese número |
| `GET /api/order-documents/:id/file` | Descarga el PDF |
| `GET /api/orders/:id/documents` | PDF asociados a una orden |

- **Asociación por número:** el nombre del archivo debe traer el número de la orden con **5 dígitos** (`Orden 00026.pdf`, `ticket 00026 (1).pdf`) o con letra y al menos 3 dígitos (`Orden D001.pdf`, `factura_t045.pdf`). `26.pdf` y `D1.pdf` no sirven (podrían ser cualquier cosa). El encabezado del PDF (`ORDEN DE TRABAJO N° D001`, `FACTURA N° D001`) también se lee con letra.
- **Nunca se adivina.** Si no se puede decidir, el PDF **se guarda igual y queda pendiente de revisión** con su motivo (`reviewReason`): `NUMBER_NOT_FOUND` (el nombre no trae número), `NUMBER_AMBIGUOUS` (trae varios), `ORDER_NOT_FOUND` (esa orden no existe todavía), `ALREADY_LINKED` (la orden ya tiene un PDF de esa clase; nunca se sobrescribe) y `PDF_INCOMPLETE` (el archivo está cortado: no cierra con `%%EOF`). Subir nunca falla por eso. Camila lo resuelve con `PUT …/order`.
- **Solo PDF**, validado por su contenido (no por la extensión), no vacío y hasta `MAX_UPLOAD_BYTES`.
- **Los archivos viven fuera del repo** y de la base: en `UPLOADS_DIR/order-documents/`, con nombres UUID que genera el servidor. La base solo guarda su descripción. Si falla el registro, el archivo se borra (no quedan huérfanos).
- **Atómico:** con dos PDF simultáneos de la misma clase para una orden, uno se asocia y el otro queda pendiente.

### Lectura del contenido (propuesta, nunca decisión)

Al subir, el servidor **lee el texto del PDF** (`unpdf`, sin OCR) y devuelve en `reading` lo que encontró: clase de documento (`ORDEN DE TRABAJO` o `FACTURA`), número y los ítems con su cantidad. En el **ticket de precios**, `toQuote: true` solo en el ítem que dice literalmente «A COTIZAR»; la orden de trabajo no trae esa marca.

- **La lectura es una propuesta para que Camila la vea, junto al PDF fuente.** No autoriza ni quita «pendiente de cotización» por sí sola: la autorización de cada procedimiento sigue cambiándose solo con `PUT /api/orders/:id/procedures/:procedureId/authorization`. La hoja de cálculo marca «A cotizar» por orden, no por procedimiento, así que tampoco se adivina a cuál corresponde.
- **El número** sale del nombre del archivo y, si el nombre no trae ninguno, del contenido. Si el nombre y el contenido discrepan, el PDF queda en revisión.
- **Motivos nuevos de revisión:** `CONTENT_UNREADABLE` (sin texto legible o con otra forma: escaneado, foto, formato distinto; `reading` es null), `NUMBER_MISMATCH` (el número de dentro no es el del nombre) y `KIND_MISMATCH` (una orden subida como ticket o al revés).
- **Sigue pendiente (P8):** órdenes manuscritas o fotografiadas. Solo se aceptan PDF con texto; lo demás se rechaza o queda en la cola, nunca se completa a mano ni por OCR.

## Editar los trabajos de una orden

Decidido por Sara el 23-dic-2026. Camila y Leidy cambian una orden ya creada: agregan un trabajo, lo quitan o le cambian
producto, piezas, dientes y color.

| Ruta | Qué hace |
|---|---|
| `POST /api/orders/:orderId/procedures` | Agrega un trabajo (nace en Recibida y autorizado). Máximo 50 por orden |
| `PUT /api/orders/:orderId/procedures/:procedureId` | Cambia el trabajo completo: lo opcional que no venga queda vacío |
| `DELETE /api/orders/:orderId/procedures/:procedureId` | Lo quita de la orden. No se borra: queda con `removedAt` |

- **Hasta cuándo:** en Recibida y En producción sí. Lista o Entregada no (`WORK_ALREADY_DONE`): Camila lo devuelve a
  producción, o se agrega un trabajo nuevo.
- **En producción** el cambio se guarda en `editSummary` («color: A1 → A2») y sale en la tarjeta del tablero como `changed`,
  hasta que el trabajo cambia de estado. Si hay varios cambios seguidos salen todos.
- **No se quita** el único trabajo de una orden (`ORDER_NEEDS_A_WORK`) ni uno con disco asociado (`WORK_HAS_DISC`): se
  perdería ese consumo.
- Una orden cancelada no se edita (`ORDER_CANCELLED`). Dos personas a la vez: la segunda recibe `WORK_CHANGED` (409).
- Bitácora: `ORDER_WORK_ADDED`, `ORDER_WORK_EDITED` y `ORDER_WORK_REMOVED`, con el trabajo antes y después.

Las reglas viven en `order-tracking` (`domain/work-rules.ts`), que conoce producción y discos; la escritura, en `orders`,
por el puerto `OrderEditing`.
