// API pública del módulo orders: otros módulos solo pueden importar desde aquí.
export { OrdersModule } from './orders.module.js';
export { OrdersLookup } from './application/orders-lookup.js';
export type { OrderRecord } from './domain/order.js';
