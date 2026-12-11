// API pública del módulo users: otros módulos solo pueden importar desde aquí.
export { UsersModule } from './users.module.js';
export { UsersLookup } from './application/users-lookup.js';
export { ROLES, toPublicUser } from './domain/user.js';
export type { PublicUser, Role, UserRecord } from './domain/user.js';
