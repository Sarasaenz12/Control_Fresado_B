# Cuentas de clientes (catálogo)

Módulo `client-accounts` (paso 3 del portal de pedidos). Con esta cuenta un doctor o un técnico-cliente entra al **catálogo**. No es un `User`: **nunca entra al aplicativo** de los trabajadores, que sigue en `autenticacion.md`.

## Endpoints

| Endpoint | Qué hace |
|---|---|
| `POST /api/portal/auth/register` | `{ email, password, name, type, rethus?, address, phone, acceptsDataPolicy: true }` → `{ client, accessToken }` y la cookie. Entra de una vez, sin aprobación, y le llega el correo de confirmación |
| `POST /api/portal/auth/login` | Correo y contraseña → lo mismo |
| `POST /api/portal/auth/refresh` | Renueva la sesión con la cookie `client_refresh_token` |
| `POST /api/portal/auth/logout` | Cierra la sesión de ese dispositivo (204) |
| `POST /api/portal/auth/forgot-password` | `{ email }` → siempre 204, tenga cuenta o no |
| `POST /api/portal/auth/reset-password` | `{ token, password }` → 204. Enlace vencido o usado: `422 EMAIL_LINK_INVALID` |
| `GET /api/portal/me` | Perfil: `{ email, emailVerified, name, type, rethus, address, phone }` |
| `PATCH /api/portal/me` | `{ name, address, phone }` → el perfil. El tipo, el ReTHUS y el correo no se cambian aquí |
| `POST /api/portal/me/email-confirmation` | Vuelve a enviar el correo de confirmación (204; `429` si acaba de salir otro) |
| `POST /api/portal/me/confirm-email` | `{ token }` → 204. Exige la sesión de esa misma cuenta |

## Reglas

- **Doctor o técnico (Sara, 28-dic-2026):** se pregunta «¿Eres odontólogo?». Al doctor se le exige el ReTHUS (`422 CLIENT_RETHUS_REQUIRED`); no se comprueba contra el registro nacional. Después solo Camila corrige el tipo o el ReTHUS (`clientes.md`).
- **Sesión de 90 días**, que se renueva cada vez que entra (`CLIENT_SESSION_TTL_SECONDS`): el catálogo se instala en el celular. En el dispositivo solo queda una cookie `HttpOnly`, nunca la contraseña.
- **Correo sin confirmar:** entra, ve sus precios y llena el carrito. Enviar un pedido pedirá el correo confirmado (paso 12).
- **Ficha:** al registrarse se crea su ficha en `clients` y Camila la ve en su lista. Los datos del perfil salen siempre de la ficha.
- **Si ya había una ficha con ese correo** (la agregó Camila), la cuenta **no** se une a ella hasta confirmar el correo: de lo contrario, cualquiera que supiera el correo vería los datos y pedidos de otro. Mientras tanto entra y ve lo que escribió (`ClientAccount.profile`).
- **Cliente apagado:** no puede entrar ni renovar la sesión.
- **Política de datos (Ley 1581):** sin aceptarla no hay cuenta; se guarda cuándo la aceptó (`policyAcceptedAt`).
- Cuenta repetida: `409 ACCOUNT_EXISTS`.

## Enlaces por correo

- El código es aleatorio (32 bytes) y en la base queda solo su SHA-256 (`ClientEmailLink`). Sirve una vez; pedir otro anula el anterior. Confirmar vence en 24 horas y cambiar la contraseña en 1 hora. Entre dos correos del mismo tipo pasa al menos un minuto.
- El enlace lleva el código después de `#`, para que no quede en los registros del servidor que entrega la página.
- **Confirmar exige la sesión de esa cuenta.** Sin eso, alguien podría registrarse con el correo de otro y esperar a que el dueño abriera el enlace para quedarse con su ficha.
- Al confirmar, la cuenta se une a la ficha que tuviera ese correo. Manda lo que escribió Camila; del registro solo se completa lo que faltaba (celular, dirección, ReTHUS).
- Cambiar la contraseña cierra todas las sesiones y también deja el correo confirmado.
- `forgot-password` responde igual y sin esperar el envío, para no revelar qué correos tienen cuenta.

## Cómo salen los correos

`common/mail` es una pieza aparte: los módulos arman el mensaje (`buttonMail`) y lo entregan a `Mailer`. **Hoy ninguno se envía.** Fuera de producción cada correo queda como una página en `MAIL_OUTBOX_DIR` (`./outbox`, fuera del repo); en producción sin proveedor no se guarda nada y queda un error en el registro. Con el dominio se agrega el proveedor en `mail.module.ts` y ahí mismo saldrán después los correos de pedidos, cotizaciones, abonos y factura.

## Separación de las dos entradas

- Tablas propias: `ClientAccount` y `ClientSession`.
- Claves de firma propias, derivadas de `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET`: un token de cliente no vale en el aplicativo ni al revés, y no hay más secretos que administrar.
- Las rutas del catálogo se marcan con `@ClientOnly()`. La cuenta queda en `request.clientAccountId`, nunca en `request.user`.
- Comparten las piezas de `common/security`: bloqueo tras 5 fallos (`CredentialCheck`, con un contador para cada entrada), cookie `HttpOnly`, firma y límite de peticiones por IP.

`test/client-accounts.e2e-spec.ts` comprueba la separación en los dos sentidos.

## Pendiente

- Proveedor de correo, con la dirección del dominio de VANTIA. **Sin él no se puede publicar el catálogo.**
- Entrar con Google.
- El texto de la política lo debe revisar un abogado antes de publicar.
- La cookie es `SameSite=Strict`: el catálogo y la API deben compartir dominio (por ejemplo `catalogo.` y `api.` del mismo), y el del catálogo va en `CORS_ORIGIN`.
