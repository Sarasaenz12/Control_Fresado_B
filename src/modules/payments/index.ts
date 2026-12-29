// API pública del módulo payments: otros módulos solo pueden importar desde aquí.
export { PaymentsModule } from './payments.module.js';
export {
  PaymentsService,
  type PaymentView,
} from './application/payments.service.js';
