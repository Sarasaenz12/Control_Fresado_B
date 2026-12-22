# Cuentas de clientes (catálogo)

Módulo `client-accounts` (paso 3 del portal de pedidos). Con esta cuenta un doctor o un técnico-cliente entra al **catálogo**. No es un `User`: **nunca entra al aplicativo** de los trabajadores, que sigue en `autenticacion.md`.

## Endpoints

| Endpoint | Qué hace |
|---|---|
| `POST /api/portal/auth/register` | `{ email, password, name, rethus?, clinic?, phone?, acceptsDataPolicy: true }` → `{ client, accessToken }` y la cookie. Entra de una vez, sin aprobación |
| `POST /api/portal/auth/login` | Correo y contraseña → lo mismo |
| `POST /api/portal/auth/refresh` | Renueva la sesión con la cookie `client_refresh_token` |
| `POST /api/portal/auth/logout` | Cierra la sesión de ese dispositivo (204) |
| `GET /api/portal/me` | Perfil: `{ email, emailVerified, name, type, rethus, clinic, phone }` |

## Reglas

- **Doctor o técnico:** no se pregunta. Con ReTHUS es doctor; sin él, técnico-cliente. No se comprueba contra el registro nacional; Camila puede corregirlo en la ficha.
- **Ficha:** al registrarse se crea su ficha en `clients` y Camila la ve en su lista. Los datos del perfil salen siempre de la ficha.
- **Si ya había una ficha con ese correo** (la agregó Camila), la cuenta **no** se une a ella hasta confirmar el correo: de lo contrario, cualquiera que supiera el correo vería los datos y pedidos de otro. Mientras tanto entra y ve lo que escribió (`ClientAccount.profile`).
- **Cliente apagado:** no puede entrar ni renovar la sesión.
- **Política de datos (Ley 1581):** sin aceptarla no hay cuenta; se guarda cuándo la aceptó (`policyAcceptedAt`).
- Cuenta repetida: `409 ACCOUNT_EXISTS`.

## Separación de las dos entradas

- Tablas propias: `ClientAccount` y `ClientSession`.
- Claves de firma propias, derivadas de `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET`: un token de cliente no vale en el aplicativo ni al revés, y no hay más secretos que administrar.
- Las rutas del catálogo se marcan con `@ClientOnly()`. La cuenta queda en `request.clientAccountId`, nunca en `request.user`.
- Comparten las piezas de `common/security`: bloqueo tras 5 fallos (`CredentialCheck`, con un contador para cada entrada), cookie `HttpOnly`, firma y límite de peticiones por IP.

`test/client-accounts.e2e-spec.ts` comprueba la separación en los dos sentidos.

## Pendiente

- Confirmar el correo (y unir la ficha) y recuperar la contraseña.
- Entrar con Google.
- El texto de la política lo debe revisar un abogado antes de publicar.
- La cookie es `SameSite=Strict`: el catálogo y la API deben compartir dominio (por ejemplo `catalogo.` y `api.` del mismo), y el del catálogo va en `CORS_ORIGIN`.
