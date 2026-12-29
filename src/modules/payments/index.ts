// API pública del módulo payments: otros módulos solo pueden importar desde aquí.
export { PaymentsModule } from './payments.module.js';
export {
  ClientReceiptsService,
  type ClientReceiptView,
} from './application/client-receipts.service.js';
export {
  PaymentsService,
  type PaymentView,
} from './application/payments.service.js';
