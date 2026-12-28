// API pública del módulo client-accounts: otros módulos solo pueden importar desde aquí.
export { ClientAccountsModule } from './client-accounts.module.js';
export { ClientProfiles } from './application/client-profiles.js';
export {
  ClientAccountId,
  ClientOnly,
} from './infrastructure/client-session.guard.js';
