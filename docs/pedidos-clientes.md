# Pedidos de los clientes

Módulo `client-orders`. El cliente envía su carrito desde el catálogo y entra a Vantia como una orden más. No guarda
nada propio: las órdenes son de `orders` y se crean con su API pública `OrderIntake`.

## Rutas

| Ruta                                | Quién                     | Qué hace                                           |
| ----------------------------------- | ------------------------- | -------------------------------------------------- |
| `POST /api/portal/orders`           | Cliente                   | Envía el pedido y devuelve número, entrega y total |
| `POST /api/portal/orders/:id/files` | Cliente, solo sus pedidos | Sube un escaneo o una foto                         |
| `GET /api/portal/me/contact`        | Cliente                   | Contacto de VANTIA y llave para transferir         |
| `GET /api/portal/transfer-qr`       | Público                   | Imagen del QR (el correo la muestra sin sesión)    |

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
- **Cada apoyo y cada toma de color es un procedimiento aparte.** Lo que no cabe en dientes ni color («Sobre implante:
  12») va en `details`: lo ven recepción y el técnico, y sale en la orden de trabajo, no en la factura.
- **Archivos**: suben después de crear la orden, con los límites de siempre. El técnico los ve con nombre neutro.
- **Correo**: resumen con precios y cómo pagar, una sola vez y sin el paciente. Si falla, la orden ya entró. Mientras no
  haya dominio queda en `outbox/`.
- Para cambiar o cancelar, el cliente le escribe a VANTIA.

## Configuración

Camila escribe la llave y sube el QR en Configuración (`PUT /api/lab-profile` y `PUT /api/lab-profile/transfer-qr`).
`API_URL` es la dirección pública del servidor, para que el correo encuentre la imagen.
