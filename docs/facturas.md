# Factura y tickets de una orden

Módulo `billing`. De cada orden salen tres papeles en PDF, como en el script (Sara, 26-dic-2026). Los sacan `ADMIN` y `RECEPTION`; al técnico se le entrega impresa la orden de trabajo.

| Papel | Tamaño | Para quién | Qué lleva |
|---|---|---|---|
| **Factura** (no fiscal) | Carta | El cliente | Nombre, dirección y celular; entrega; trabajos, precios y total. **Sin abonos ni saldo**: eso se le informa por correo |
| **Ticket de precios** | 80 mm | El laboratorio | Cliente y su código, trabajos, precios y total |
| **Orden de trabajo** | 80 mm | El técnico | Número, prioridad, entrega, **código del cliente** y trabajos con casilla «Listo». Sin precios ni nombre del cliente |

Ninguno lleva datos del paciente. Lo que el cliente no tiene en su ficha se omite. Una orden sin ficha unida sale sin código.

## Endpoints

| Endpoint | Qué hace |
|---|---|
| `GET /api/orders/:orderId/invoices` | Facturas sacadas, de la primera a la última |
| `POST /api/orders/:orderId/invoices` | Saca una factura y la guarda |
| `GET /api/orders/:orderId/invoices/:invoiceId/file` | Su PDF |
| `GET /api/orders/:orderId/price-ticket` | Ticket de precios (se dibuja con la orden como está) |
| `GET /api/orders/:orderId/work-order` | Orden de trabajo (igual) |
| `GET` / `PUT /api/lab-profile` | Nombre, celular, correo, dirección, nota al pie y llave para transferir (esta no sale en los papeles: la ven los clientes al enviar un pedido). Solo `ADMIN` |
| `GET` / `PUT /api/lab-profile/logo` | Logo PNG o JPEG (campo `file`). Solo `ADMIN` |
| `GET` / `PUT /api/lab-profile/transfer-qr` | Código QR para transferir, igual que el logo. Solo `ADMIN` |

## Reglas

- **La factura se conserva tal como salió**: se guarda el PDF. Si algo cambia se saca otra, que lleva el mismo número con su versión (`D001 · versión 2`). No tiene consecutivo propio ni se borra.
- **Dos personas al tiempo** no reciben la misma versión: la segunda responde `409 INVOICE_VERSION_TAKEN`.
- **Trabajos sin precio** salen como «A cotizar» o «Sin precio», no suman, y el papel avisa que el total puede cambiar.
- **Lo rechazado** no sale. **De una orden cancelada** no se saca ningún papel (`422 ORDER_CANCELLED`); las facturas anteriores se siguen viendo.
- **Papeles nuevos, datos nuevos:** cambiar el nombre, el contacto o el logo no toca las facturas ya sacadas.
- **El logo se prueba antes de guardarlo** (`422 LOGO_INVALID`): una imagen dañada rompería todos los papeles.
- La letra del PDF no tiene estrellas ni emojis: se quitan del nombre del trabajo.
- Los PDF y el logo viven en `UPLOADS_DIR/invoices/`, fuera del repo.
- Quedan en la bitácora `ORDER_INVOICE_ISSUED`, `LAB_PROFILE_UPDATED` y `LAB_LOGO_CHANGED`.
