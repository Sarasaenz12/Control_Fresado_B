import type { Role, UserRecord } from './user.js';

/**
 * Regla: siempre debe quedar al menos un ADMIN activo; si no, nadie podría administrar el sistema.
 * Devuelve true si aplicar `patch` a `current` dejaría la app sin administradores activos.
 * `otherActiveAdmins` cuenta los ADMIN activos distintos de `current`.
 */
export function wouldLeaveNoActiveAdmin(
  current: UserRecord,
  patch: { role?: Role; active?: boolean },
  otherActiveAdmins: number,
): boolean {
  const isActiveAdminNow = current.role === 'ADMIN' && current.active;
  const role = patch.role ?? current.role;
  const active = patch.active ?? current.active;
  const staysActiveAdmin = role === 'ADMIN' && active;
  return isActiveAdminNow && !staysActiveAdmin && otherActiveAdmins === 0;
}
