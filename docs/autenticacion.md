# Autenticación y sesión

Decisiones del módulo `auth` (issue #8). No hay registro público: los usuarios los crea Camila (issue #10). Los clientes del catálogo tienen otra entrada, aparte: `cuentas-clientes.md`.

## Cómo funciona

| Endpoint | Qué hace |
|---|---|
| `POST /api/auth/login` | Correo + contraseña → `{ user, accessToken }` y cookie `refresh_token` |
| `POST /api/auth/refresh` | Con la cookie → nueva sesión (renueva la cookie y la vigencia de la sesión) |
| `POST /api/auth/logout` | Revoca la sesión en el servidor y borra la cookie (204) |

- **Token de acceso** (15 min, `ACCESS_TOKEN_TTL_SECONDS`): viaja en el cuerpo; el frontend lo guarda **solo en memoria** y lo manda en `Authorization: Bearer`. No se usa `localStorage`: un XSS lo robaría.
- **Token de refresco** (7 días, `REFRESH_TOKEN_TTL_SECONDS`): solo en cookie `HttpOnly`, `SameSite=Strict`, `Secure` en producción y `Path=/api/auth`. JavaScript no la lee y no viaja en el resto de peticiones.
- Los dos usan **secretos distintos** (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, mínimo 32 caracteres, sin valor por defecto): un refresco nunca sirve como acceso. Genéralos con `openssl rand -hex 32`.
- Al recargar la página el frontend llama a `refresh` para recuperar la sesión.

## Seguridad

- Contraseñas con bcrypt (costo 12). Nunca se guardan ni se registran en claro; el log de peticiones no escribe cuerpos.
- **Mismo error** (`401 INVALID_CREDENTIALS`) para correo inexistente, contraseña errónea y usuario inactivo: no revela qué usuarios existen. Cuando el correo no existe se compara contra un hash de relleno para igualar el tiempo de respuesta.
- **Bloqueo temporal:** 5 fallos seguidos bloquean ese correo 15 minutos (`429 TOO_MANY_ATTEMPTS`, con `details.retryAfterSeconds`). Un login correcto borra los fallos. El contador vive en memoria (un solo proceso); si la API se replica habrá que moverlo a un almacén compartido.
- Un usuario desactivado no puede renovar la sesión: `refresh` consulta que siga activo.

## Compromisos conocidos

- **Sesiones revocables:** cada inicio de sesión crea una fila en `RefreshSession` y el token de refresco lleva su id (`jti`). El token solo vale mientras esa sesión exista: `logout` la borra (solo la de ese dispositivo), y cambiar la contraseña, cambiar el rol o desactivar a la persona borra **todas** las suyas, en la misma transacción que el cambio. Un refresh token robado deja de servir al cerrar sesión. Reactivar a alguien no resucita sesiones viejas. Las sesiones vencidas se limpian al iniciar sesión.
- Al desplegar esta versión, los refresh tokens anteriores (sin `jti`) dejan de valer: cada persona inicia sesión una vez de nuevo.
- El token de acceso (sin estado) vive hasta 15 min aunque se revoque la sesión o se desactive al usuario; el efecto se nota en el siguiente `refresh`.

## Roles y permisos (issue #9)

Dos guards globales, en este orden: `JwtAuthGuard` (sesión → 401) y `RolesGuard` (rol → 403).

- **Todo exige sesión** salvo lo marcado `@Public()`: `login`, `refresh`, `logout` y `/health`.
- **Sin `@Roles(...)` la ruta es solo para ADMIN.** Un endpoint nuevo nace cerrado y se abre a propósito. Edgar y Leidy solo entran donde se escriba su rol.
- Los decorators son transversales y viven en `common/security`: `import { Public, Roles } from '../../common/security/access-control.js'`. Los roles (`Role`, `ROLES`) también, para que `auth` y `users` no se importen entre sí.

### Recepción (`RECEPTION`, Leidy)

Decidido por Sara el 22-dic-2026; comprobado en `test/reception.e2e-spec.ts`.

- **Puede:** ver y crear órdenes, sincronizar la hoja, unir una orden con su cliente, «Falta información», cancelar y reabrir una orden, ver el tablero y mover tarjetas (con las mismas reglas del laboratorio), y ver, agregar y editar clientes. Lee el catálogo con sus precios y la lista de colores, que necesita para crear una orden.
- **No puede:** cambiar precios, el área ni la autorización de un trabajo; apagar un cliente; devolver a producción lo entregado; ni entrar a discos, inventario, verificación, documentos, reportes, bitácora o usuarios.

| Ruta | Anónimo | Camila (ADMIN) | Edgar (TECHNICIAN) |
|---|---|---|---|
| `@Public()` | 200 | 200 | 200 |
| `@Roles('ADMIN','TECHNICIAN')` (p. ej. el tablero de producción) | 401 | 200 | 200 |
| `@Roles('ADMIN')` (inventario, reportes, configuración) | 401 | 200 | **403** |
| sin `@Roles` | 401 | 200 | **403** |

La matriz está probada en `test/roles.e2e-spec.ts`. Cada módulo nuevo debe añadir sus casos cuando exponga endpoints para Edgar (órdenes, discos asignados, historial propio).
