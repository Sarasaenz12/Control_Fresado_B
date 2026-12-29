# Pedidos de los clientes

Módulo `client-orders`. El cliente envía su carrito desde el catálogo y entra a Vantia como una orden más. No guarda
nada propio: las órdenes son de `orders` y se crean con su API pública `OrderIntake`.

## Rutas

| Ruta                                                 | Quién                     | Qué hace                                                                            |
| ---------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------- |
| `POST /api/portal/orders`                            | Cliente                   | Envía el pedido y devuelve número, entrega y total                                  |
| `POST /api/portal/orders/:id/files`                  | Cliente, solo sus pedidos | Sube un escaneo o una foto                                                          |
| `GET /api/portal/me/orders`                          | Cliente                   | Sus pedidos, los más recientes primero                                              |
| `GET /api/portal/me/orders/:id`                      | Cliente, solo sus pedidos | Avance, pagos, paciente, archivos y factura                                         |
| `GET /api/portal/me/orders/:id/invoice`              | Cliente, solo sus pedidos | PDF de la última factura                                                            |
| `POST /api/portal/me/orders/:id/receipts`            | Cliente, solo sus pedidos | Sube el comprobante de un pago                                                      |
| `POST /api/portal/me/orders/:id/works/:workId/quote` | Cliente, solo sus pedidos | Acepta o no una cotización                                                          |
| `GET /api/portal/me/payments`                        | Cliente, solo lo suyo     | «Mis pagos»: anotados, comprobantes en revisión y lo que debe, de todos sus pedidos |
| `GET /api/portal/me/contact`                         | Cliente                   | Contacto de VANTIA y llave para transferir                                          |
| `GET /api/portal/transfer-qr`                        | Público                   | Imagen del QR (el correo la muestra sin sesión)                                     |

## Reglas

- **Solo con el correo confirmado** (`EMAIL_NOT_CONFIRMED`): sin eso no se sabe si la ficha es suya.
- **Siempre es de laboratorio.** Con un solo técnico activo queda asignada a él; con varios la reparte recepción.
- **El precio lo pone el servidor**, de la lista de ese cliente. Si no es el que vio (`PRICES_CHANGED`), no se envía: el
  catálogo le muestra el nuevo y vuelve a enviar.
- **Número**: el siguiente al mayor de su letra (`D` doctores, `T` técnicos). Se da por turnos, así dos pedidos a la vez
  no reciben el mismo. Mientras viva el formulario de Google el catálogo no se publica, porque allá numera el script. Si
  la hoja trae un número que ya es de un pedido del catálogo, esa fila se salta (`NUMBER_TAKEN_BY_CATALOG`).
- **Enviar dos veces no crea dos órdenes**: `requestKey` identifica el envío.
- **Paciente**: el nombre es obligatorio; la identificación solo si se pide el escaneo al paciente
  (`PATIENT_IDENTIFICATION_REQUIRED`). Sin marcar la autorización no se recibe, y queda como declarada por el cliente.
- **Cada apoyo, encía adicional y toma de color es un procedimiento aparte.** Lo que no cabe en dientes ni color (sobre diente o
  implante, color por confirmar, anodizado, día del escaneo, indicaciones) va en `answers`, respuesta por respuesta.
  Recepción y Camila lo cambian en la orden como cualquier otro dato del trabajo, y también lo escriben en las hechas a
  mano; nada es obligatorio. `details` es lo mismo en una línea: lo ven recepción, el técnico y el cliente, y sale en la
  orden de trabajo, no en la factura.
- **Esperar el diseño** (`answers.waitsForDesign`): los apoyos y la encía adicional pueden quedar para que VANTIA los defina
  en el diseño. Van sin dientes y «A cotizar»; Leidy o Camila les ponen el valor y el cliente lo acepta o no.
- **Dos colores** (`answers.secondAnodizing`): un abutment bicolor se cobra dos veces, una por color.
- **Para qué son los STL** (`scanUse`): diseño o fresado. Queda en las observaciones, donde lo lee el técnico.
- **Archivos**: suben después de crear la orden, con los límites de siempre. El técnico los ve con nombre neutro.
- **Qué sigue** (`nextSteps`): lo que el cliente debe llevar o esperar según lo que pidió y lo que falta del caso
  (`pendingCase`: solo el modelo físico; los STL van con el pedido, el catálogo no deja enviarlo sin ellos). Es el mismo texto en la respuesta y en el correo; lo que falta queda también en
  las observaciones, para el laboratorio.
- **Correo**: resumen con precios y cómo pagar, una sola vez y sin el paciente. Si falla, la orden ya entró. Mientras no
  haya dominio queda en `outbox/`.
- Para cambiar o cancelar, el cliente le escribe a VANTIA.

## Mis pedidos

- Salen **todas las órdenes unidas a su ficha**: las del catálogo, las del formulario y las hechas a mano. La de otro
  cliente responde como si no existiera (404), y sin el correo confirmado no se ve ninguna.
- **Estado de la orden**: el de su trabajo más atrasado, pero con uno solo empezado ya está «En producción». Los
  rechazados no cuentan.
- Ve el texto de «Falta información» y el motivo de la cancelación **tal como los escribió VANTIA**.
- **No ve** quién la hace, quién anotó un abono, los abonos anulados, el motivo de un descuento ni los enlaces al Drive.
- **Saldo**: si solo el formulario dice que pagó una parte, `due` es `null`, porque no se sabe cuánto falta.
- **Cotización**: mientras espera su respuesta, `quote.amount` es lo que pagaría, con Prime. Al
  responder manda ese valor: si VANTIA lo cambió, `QUOTE_CHANGED` y lo mira de nuevo. Si el trabajo ya se empezó puede
  aceptarla, no rechazarla (`QUOTE_ALREADY_STARTED`). Queda sin trabajador (`changedById` nulo) y con origen `CATALOG`.
- **Comprobantes**: sube la foto o el PDF y ve si está en revisión o por qué no sirvió. El abono lo anota VANTIA (ver
  [pagos](pagos.md)); al anotarlo sale en sus pagos.
- **Archivos que faltan**: se suben con la misma ruta del pedido, mientras la orden no esté cancelada.

## Configuración

Camila escribe la llave y sube el QR en Configuración (`PUT /api/lab-profile` y `PUT /api/lab-profile/transfer-qr`).
`API_URL` es la dirección pública del servidor, para que el correo encuentre la imagen.
