# Gestión de usuarios

Módulo `users` (issue #10). Solo `ADMIN` (Camila). No hay registro público.

| Endpoint | Qué hace |
|---|---|
| `GET /api/users` | Lista (ordenada por nombre) |
| `GET /api/users/:id` | Consulta uno |
| `POST /api/users` | Crea `{ email, name, role, password }` |
| `PATCH /api/users/:id` | Edita `name`, `role` y/o `active` |
| `PUT /api/users/:id/password` | Define una contraseña nueva (204) |

## Reglas

- **No se elimina, se desactiva** (`active: false`). Por eso no existe `DELETE`: el historial siempre puede mostrar quién hizo cada acción. Un usuario desactivado no puede iniciar sesión ni renovarla.
- **Siempre queda al menos un ADMIN activo** (`422 LAST_ADMIN`): no se puede desactivar ni bajar de rol al último. Regla pura en `domain/last-admin.ts`; protege también contra que Camila se bloquee a sí misma.
- **Correo único**, sin distinguir mayúsculas (`409 EMAIL_TAKEN`). Se guarda en minúsculas.
- **Contraseña:** 10 a 72 caracteres (72 es lo que bcrypt distingue). Se guarda solo el hash; ninguna respuesta lo incluye.
- Los roles son `ADMIN` y `TECHNICIAN`.

## Pendiente

- **Auditoría:** el criterio «cada cambio queda en la auditoría» espera al módulo `audit` (M8). Cuando exista, `UsersService` llamará a su API pública en crear, editar, desactivar y cambiar contraseña.
- Que cada persona cambie su propia contraseña (hoy la restablece Camila). Se añade con el primer caso real; no antes.
