/** Roles del sistema: Camila administra (ADMIN), Edgar fresa (TECHNICIAN). */
export const ROLES = ['ADMIN', 'TECHNICIAN'] as const;
export type Role = (typeof ROLES)[number];

/** Usuario tal como lo necesita quien debe autenticarlo (incluye el hash: nunca sale por la API). */
export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
  active: boolean;
}

/** Lo que sí se puede mostrar. */
export type PublicUser = Pick<UserRecord, 'id' | 'email' | 'name' | 'role'>;

export function toPublicUser(user: UserRecord): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}
