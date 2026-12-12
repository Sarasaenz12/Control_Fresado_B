// API pública del módulo verification: otros módulos solo pueden importar desde aquí.
export { VerificationModule } from './verification.module.js';
export { VerificationLookup } from './application/verification-lookup.js';
export type {
  ValidVerification,
  VerifiedMilling,
} from './application/verification-lookup.js';
