// API pública del módulo billing: otros módulos solo pueden importar desde aquí.
export { BillingModule } from './billing.module.js';
export {
  LabProfileService,
  type LabProfileView,
} from './application/lab-profile.service.js';
export { longDay, money } from './domain/paper-text.js';
