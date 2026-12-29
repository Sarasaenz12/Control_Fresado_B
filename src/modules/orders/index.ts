// API pública del módulo orders: otros módulos solo pueden importar desde aquí.
export { OrdersModule } from './orders.module.js';
export { OrdersLookup } from './application/orders-lookup.js';
export { OrderAssignment } from './application/order-assignment.js';
export { OrderQuotes } from './application/order-quotes.js';
export { OrderEditing } from './application/order-editing.js';
export {
  OrderIntake,
  type PlacedOrder,
  type PlacedWork,
} from './application/order-intake.js';
export {
  CHOSEN_METHODS,
  MAX_OBSERVATIONS,
  type ChosenMethod,
  type RequestDetails,
} from './domain/order-request.js';
export { ORDER_PRIORITIES, type OrderPriority } from './domain/order.js';
export type { OrderView } from './application/order-view.js';
export { OrderCancellation } from './application/order-cancellation.js';
export type { OrderRecord } from './domain/order.js';
// El saldo de una orden: lo usa Pagos para listar lo que se debe y para no cobrar de más.
export { balanceOf, type OrderBalance } from './domain/order-balance.js';
export {
  PRIME_PERCENT,
  priceOrder,
  workPrice,
  type OrderPricing,
  type WorkPrice,
} from './domain/order-price.js';
export { normalizeStatusNote } from './domain/order-status.js';
export { editableOrder } from './application/order-access.js';
// La fecha comprometida se calcula igual en la orden y en el tablero de producción.
export { dueDay } from './domain/due-date.js';
export { OrderRequestLookup } from './application/order-request-lookup.js';
export { OrderListing } from './application/order-listing.js';
export {
  cleanAnswers,
  describeAnswers,
  type WorkAnswers,
} from './domain/work-answers.js';
export {
  answerQuoteSchema,
  answersSchema,
  listOrdersQuerySchema,
  setQuoteSchema,
  toothSchema,
  workSchema,
  type AnswerQuoteDto,
  type ListOrdersQueryDto,
  type SetQuoteDto,
  type WorkDto,
} from './dto/orders.dto.js';
