import type { UserRecord } from './user.js';

/**
 * ¿Este cambio obliga a cerrar todas las sesiones de la persona? Sí si cambia la contraseña, el rol o
 * se desactiva: un refresh token robado o con permisos viejos no debe sobrevivir a eso.
 * Cambiar solo el nombre, o reactivar, no toca las sesiones.
 */
export function revokesSessions(
  current: Pick<UserRecord, 'role' | 'active'>,
  patch: Partial<Pick<UserRecord, 'passwordHash' | 'role' | 'active'>>,
): boolean {
  if (patch.passwordHash !== undefined) return true;
  if (patch.role !== undefined && patch.role !== current.role) return true;
  return patch.active === false && current.active;
}
