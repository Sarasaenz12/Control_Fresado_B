// API pública del módulo users: otros módulos solo pueden importar desde aquí.
export { UsersModule } from './users.module.js';
export { UsersLookup } from './application/users-lookup.js';
export {
  TechniciansLookup,
  type Technician,
} from './application/technicians-lookup.js';
export { UserSessions } from './application/user-sessions.js';
export { ROLES, toPublicUser, toUserView } from './domain/user.js';
export type { PublicUser, Role, UserRecord, UserView } from './domain/user.js';
