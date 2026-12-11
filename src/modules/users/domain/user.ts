import type { Role } from '../../../common/security/role.js';

export { ROLES } from '../../../common/security/role.js';
export type { Role };

/** Usuario tal como lo necesita quien debe autenticarlo (incluye el hash: nunca sale por la API). */
export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  createdAt: Date;
}

/** Lo mínimo que se muestra de una persona (sesión). */
export type PublicUser = Pick<UserRecord, 'id' | 'email' | 'name' | 'role'>;

/** Lo que ve quien administra usuarios: nunca incluye el hash. */
export type UserView = PublicUser & Pick<UserRecord, 'active' | 'createdAt'>;

export function toPublicUser(user: UserRecord): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export function toUserView(user: UserRecord): UserView {
  return {
    ...toPublicUser(user),
    active: user.active,
    createdAt: user.createdAt,
  };
}
