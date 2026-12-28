# Clientes

Módulo `clients` (paso 3 del portal de pedidos, primera parte). Quién pide a VANTIA. `ADMIN` y `RECEPTION`: el técnico del laboratorio trabaja con el número de orden.

## La ficha

| Campo | Qué es |
|---|---|
| `code` | `CD001` doctores, `CT001` técnicos-clientes, cada uno con su cuenta. Lo asigna Vantia al crear la ficha; no se edita, no se reutiliza y no cambia si se reclasifica al cliente. Es lo que identifica al cliente en la orden de trabajo del técnico |
| `name` | Nombre de la persona. Hay una ficha por persona, no por clínica |
| `type` | `DOCTOR` o `DENTAL_TECHNICIAN` (técnico-cliente, que compra; no es el técnico del laboratorio) |
| `rethus` | Solo doctores, al menos 7 dígitos. Se guardan solo los dígitos. No se comprueba contra el registro nacional |
| `address`, `phone` | Datos de contacto opcionales |
| `email` | Opcional y **único**, en minúsculas |
| `active` | Apagado: no se puede elegir en órdenes nuevas; las que tiene se conservan |

Lo que no se sabe queda en `null`. Un cliente **no necesita cuenta en el portal**.

## Endpoints

| Endpoint | Qué hace |
|---|---|
| `GET /api/clients` | Todos, por nombre, con los apagados incluidos |
| `GET /api/clients/:id` | Un cliente (`404 CLIENT_NOT_FOUND`) |
| `POST /api/clients` | `{ name, type, rethus?, address?, phone?, email? }` |
| `PATCH /api/clients/:id` | Cambia los campos enviados, incluido `active` |

## Reglas

- **Quien tiene ReTHUS es doctor** (Sara, 22-dic-2026): un técnico-cliente no puede llevarlo (`422 CLIENT_RETHUS_NOT_ALLOWED`). A un doctor no se le exige, porque Camila puede no saberlo. Menos de 7 dígitos: `422 CLIENT_RETHUS_INVALID`.
- **Tipo y ReTHUS de una ficha ya creada:** solo los cambia Camila (Sara, 28-dic-2026), porque deciden qué precios ve el cliente. Leidy edita lo demás (`403`).
- **Dirección en vez de clínica (Sara, 28-dic-2026):** opcional en la ficha que crean Camila o Leidy y obligatoria en el catálogo. Lo que se había escrito en «Clínica» no se pasó a la dirección, porque no lo es: queda en la columna `clinic`, sin uso.
- **Correo repetido:** `409 CLIENT_EMAIL_EXISTS`. Sin correo pueden ir varios.
- **No se borra, se apaga.** Cada cambio queda en la bitácora (`CLIENT_CREATED`, `CLIENT_UPDATED`).
- **Uso en las órdenes:** ver `ordenes.md`. El módulo `orders` lo consulta con `ClientsLookup`.

## Pendiente

- El tipo no decide todavía la letra del número de las órdenes a mano: mientras viva el Google Form siguen sin letra (`ordenes.md`).
