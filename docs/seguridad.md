# Seguridad HTTP (endurecimiento)

Lo que protege la API además de la autenticación y los roles (ver `autenticacion.md`).

## Cabeceras de seguridad (helmet)

Todas las respuestas llevan las cabeceras de `helmet`: `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Strict-Transport-Security`, etc., y una política de contenido muy estricta (`default-src 'none'; frame-ancestors 'none'`), porque la API solo devuelve JSON o archivos. `X-Powered-By` no se envía.
La documentación interactiva (`/api/docs`, solo fuera de producción) queda sin esa política para poder cargar sus scripts.

## Límite de peticiones por IP

| Variable | Por defecto | Aplica a |
|---|---|---|
| `RATE_LIMIT_PER_MINUTE` | 300 | todas las rutas, salvo `/api/health*` |
| `AUTH_RATE_LIMIT_PER_MINUTE` | 20 | `POST /api/auth/login` y `/api/auth/refresh`; en el catálogo, `/api/portal/auth/register`, `/login` y `/refresh` |

Al pasarse responde `429` con `{ status: 429, code: "TOO_MANY_REQUESTS", message }`.
Es independiente del bloqueo por cuenta (5 contraseñas malas → 15 min, código `TOO_MANY_ATTEMPTS`): este frena a una IP que prueba muchas cuentas; aquel protege a una cuenta atacada desde muchas IP.
El contador vive en memoria del proceso: con varias réplicas, cada una cuenta por separado (suficiente para una sola instancia; si se escala, se pasa a un almacén compartido).

### Detrás de un proxy o balanceador

Con `TRUST_PROXY=true` la IP sale de `X-Forwarded-For` (un salto de confianza). Sin esto, todos los clientes compartirían la IP del proxy y se bloquearían entre sí. Actívalo solo si hay un proxy de confianza delante: de lo contrario cualquiera podría falsear su IP.

## CORS y origen de las peticiones

- `CORS_ORIGIN`: orígenes del frontend separados por coma, con la forma `https://app.ejemplo.co` (esquema, host y puerto opcional). **Se valida al arrancar:** un `*`, una ruta, una barra final o un valor mal escrito hacen que la API no arranque, en vez de abrirse en silencio. En producción pon solo el dominio real.
- Solo esos orígenes reciben respuesta CORS, con credenciales (la cookie de refresco), los métodos `GET POST PUT PATCH DELETE` y las cabeceras `Authorization` y `Content-Type`. El navegador guarda el preflight 10 minutos.
- **Defensa contra CSRF:** además de `SameSite=Strict`, `POST /api/auth/refresh` y `/api/auth/logout` (y las mismas de `/api/portal/auth`) responden `403 FORBIDDEN_ORIGIN` si traen un `Origin` que no está en la lista.
- Todas las respuestas de `/api` llevan `Cache-Control: no-store` (la documentación interactiva queda fuera): ni el navegador ni un proxy guardan datos de sesión o del laboratorio.

## Secretos y registros

- Los secretos (`JWT_*`, base de datos, Google) llegan solo por variables de entorno; `.env` no se sube y el CI corre gitleaks.
- Los registros guardan método, ruta, estado y duración; nunca cuerpos, cabeceras ni cookies. Los errores inesperados responden un mensaje genérico (la causa va solo al registro).
- Rotar los secretos de sesión: cambiar `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` y reiniciar; todas las sesiones se cierran y cada usuario vuelve a iniciar sesión.

## Dependencias

`npm audit --omit=dev --audit-level=high` corre en el CI (`seguridad`) y Dependabot abre PRs semanales.
