import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { PapersService } from '../../billing/index.js';
import type { ClientProfiles } from '../../client-accounts/index.js';
import type { QuotingService } from '../../order-tracking/index.js';
import {
  PRIME_PERCENT,
  type OrderListing,
  type OrderRequestLookup,
  type OrderView,
} from '../../orders/index.js';
import type {
  ClientReceiptsService,
  ClientReceiptView,
  PaymentsService,
  PaymentView,
} from '../../payments/index.js';
import type {
  ProductionLookup,
  ProductionState,
  WorkProgress,
} from '../../production/index.js';
import { orderProgress } from '../domain/order-progress.js';

/** Una orden en la lista del cliente. Nada de quién la hace, quién anotó ni por qué se hizo un descuento. */
export interface MyOrderSummary {
  id: string;
  number: string;
  receivedAt: string;
  dueDate: string;
  priority: OrderView['priority'];
  /** null = ninguno de sus trabajos se va a hacer. */
  state: ProductionState | null;
  patientName: string | null;
  /** Qué falta, con el texto de VANTIA; null = nada. */
  missingInfo: string | null;
  cancellation: OrderView['cancellation'];
  /** Pesos, de lo que ya tiene precio. */
  total: number;
  /** false = hay trabajos sin precio: el total puede subir. */
  totalIsFinal: boolean;
  paymentStatus: OrderView['paymentStatus'];
  /** Lo que debe; null = pagó una parte por fuera de Vantia y no se sabe cuánto. */
  due: number | null;
  /** Hay una cotización que espera su respuesta. */
  hasQuoteToAnswer: boolean;
}

export interface MyWork {
  id: string;
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
  details: string | null;
  rejected: boolean;
  state: ProductionState;
  units: number;
  /** Pesos por todas las unidades, sin Prime; null = todavía no tiene precio. */
  amount: number | null;
  /** Cotización que espera su respuesta, en pesos y con Prime: lo que va a pagar. */
  quote: { amount: number } | null;
}

export interface MyOrder extends MyOrderSummary {
  works: MyWork[];
  subtotal: number;
  prime: number;
  discount: number;
  paid: number;
  /** Lo que VANTIA le devuelve: pagó de más o la orden se canceló. */
  toReturn: number;
  payments: Pick<PaymentView, 'id' | 'amount' | 'paidOn' | 'method'>[];
  /** Comprobantes que subió y no son un pago todavía: en revisión (`rejection` nulo) o con el porqué de que no sirva. */
  receipts: MyReceipt[];
  patient: { name: string | null; identification: string | null } | null;
  observations: string | null;
  /** Nombre null = llegó del formulario. */
  files: { id: string; position: number; name: string | null }[];
  /** La última que sacó VANTIA; null = todavía no hay. */
  invoice: { version: number; total: number; issuedAt: string } | null;
}

export interface MyReceipt {
  id: string;
  name: string;
  sentAt: string;
  rejection: string | null;
}

export interface MyOrdersPage {
  items: MyOrderSummary[];
  total: number;
}

/** «Mis pagos»: lo que VANTIA le anotó, lo que está en revisión y lo que debe, de todos sus pedidos. */
export interface MyPayments {
  /** Pedidos con saldo; `due` null = pagó una parte por fuera de Vantia y no se sabe cuánto falta. */
  owing: { orderId: string; number: string; due: number | null }[];
  payments: (MyOrder['payments'][number] & {
    orderId: string;
    number: string;
  })[];
  receipts: { id: string; sentAt: string; orderId: string; number: string }[];
}

type Progress = Map<string, WorkProgress>;

/** Órdenes que se leen por página para «Mis pagos». */
const ORDERS_AT_ONCE = 200;

const stateOf = (progress: Progress, workId: string) =>
  progress.get(workId)?.state ?? 'RECEIVED';

/** Lo que falta por pagar. Si solo el formulario dice que pagó, manda eso y no se inventa cuánto. */
const dueOf = ({ balance, paymentStatus }: OrderView) => {
  if (!balance.reported || paymentStatus === 'PENDING') return balance.due;
  return paymentStatus === 'PAID' ? 0 : null;
};

const toSummary = (
  order: OrderView,
  progress: Progress,
  patientName: string | null,
): MyOrderSummary => ({
  id: order.id,
  number: order.number,
  receivedAt: order.receivedAt,
  dueDate: order.dueDate,
  priority: order.priority,
  state: orderProgress(
    order.procedures
      .filter((p) => p.authorization !== 'REJECTED')
      .map((p) => stateOf(progress, p.id)),
  ),
  patientName,
  missingInfo: order.missingInfo,
  cancellation: order.cancellation,
  total: order.pricing.total,
  totalIsFinal: order.balance.totalIsFinal,
  paymentStatus: order.paymentStatus,
  due: dueOf(order),
  hasQuoteToAnswer:
    !order.cancellation &&
    order.procedures.some((p) => p.quote === 'AWAITING_ANSWER'),
});

const quoteOf = (
  { quote, price }: OrderView['procedures'][number],
  priority: OrderView['priority'],
) => {
  if (quote !== 'AWAITING_ANSWER' || price.unitPrice === null) return null;
  const amount = price.units * price.unitPrice;
  const prime =
    priority === 'PRIME' ? Math.round((amount * PRIME_PERCENT) / 100) : 0;
  return { amount: amount + prime };
};

const toReceipt = ({
  id,
  name,
  sentAt,
  rejection,
}: ClientReceiptView): MyReceipt => ({
  id,
  name,
  sentAt,
  rejection: rejection?.reason ?? null,
});

/** «Mis pedidos»: las órdenes unidas a la ficha del cliente, también las del formulario y las hechas a mano. */
export class MyOrdersService {
  constructor(
    private readonly profiles: Pick<ClientProfiles, 'buyer'>,
    private readonly orders: OrderListing,
    private readonly requests: OrderRequestLookup,
    private readonly production: ProductionLookup,
    private readonly payments: Pick<PaymentsService, 'list' | 'listActive'>,
    private readonly papers: Pick<
      PapersService,
      'listInvoices' | 'invoiceFile'
    >,
    private readonly receipts: Pick<
      ClientReceiptsService,
      'list' | 'listWaiting' | 'send'
    >,
    private readonly quoting: Pick<QuotingService, 'answer'>,
  ) {}

  async list(
    accountId: string,
    page: { limit: number; offset: number },
  ): Promise<MyOrdersPage> {
    const { clientId } = await this.profiles.buyer(accountId);
    const [{ items, total }, progress] = await Promise.all([
      this.orders.list({ clientId, ...page }),
      this.production.progress(),
    ]);
    const patients = await this.requests.patientNames(items.map((o) => o.id));
    return {
      items: items.map((o) =>
        toSummary(o, progress, patients.get(o.id) ?? null),
      ),
      total,
    };
  }

  async get(accountId: string, orderId: string): Promise<MyOrder> {
    const order = await this.own(accountId, orderId);
    const [progress, request, files, payments, invoices, receipts] =
      await Promise.all([
        this.production.progress(),
        this.requests.find(orderId),
        this.requests.listFiles(orderId),
        this.payments.list(orderId),
        this.papers.listInvoices(orderId),
        this.receipts.list(orderId),
      ]);
    const patient = request?.patient ?? null;
    const invoice = invoices.at(-1);
    return {
      ...toSummary(order, progress, patient?.name ?? null),
      works: order.procedures.map((p) => ({
        id: p.id,
        workType: p.workType,
        pieces: p.pieces,
        teeth: p.teeth,
        color: p.color,
        details: p.details,
        rejected: p.authorization === 'REJECTED',
        state: stateOf(progress, p.id),
        units: p.price.units,
        amount: p.price.amount,
        quote: quoteOf(p, order.priority),
      })),
      subtotal: order.pricing.subtotal,
      prime: order.pricing.prime,
      discount: order.pricing.discount?.amount ?? 0,
      paid: order.balance.paid,
      toReturn: order.balance.toReturn,
      // Uno anulado fue un error de VANTIA al anotar: no es un pago del cliente.
      payments: payments
        .filter((p) => p.voided === null)
        .map(({ id, amount, paidOn, method }) => ({
          id,
          amount,
          paidOn,
          method,
        })),
      // El que ya se anotó sale como pago.
      receipts: receipts.filter((r) => r.state !== 'RECORDED').map(toReceipt),
      patient,
      observations: request?.observations ?? null,
      files: files.map(({ id, position, stored }) => ({
        id,
        position,
        name: stored?.name ?? null,
      })),
      invoice: invoice
        ? {
            version: invoice.version,
            total: invoice.total,
            issuedAt: invoice.issuedAt,
          }
        : null,
    };
  }

  async listPayments(accountId: string): Promise<MyPayments> {
    const orders = await this.everyOrder(accountId);
    const numbers = new Map(orders.map((o) => [o.id, o.number]));
    const ids = [...numbers.keys()];
    const [payments, receipts] = await Promise.all([
      this.payments.listActive(ids),
      this.receipts.listWaiting(ids),
    ]);
    const numberOf = (orderId: string) => numbers.get(orderId) ?? '';
    return {
      owing: orders
        .filter((o) => !o.cancellation && dueOf(o) !== 0)
        .map((o) => ({ orderId: o.id, number: o.number, due: dueOf(o) })),
      payments: payments.map(({ id, amount, paidOn, method, orderId }) => ({
        id,
        amount,
        paidOn,
        method,
        orderId,
        number: numberOf(orderId),
      })),
      receipts: receipts.map(({ id, sentAt, orderId }) => ({
        id,
        sentAt,
        orderId,
        number: numberOf(orderId),
      })),
    };
  }

  /** La última factura, tal como salió. */
  async invoice(accountId: string, orderId: string) {
    await this.own(accountId, orderId);
    const last = (await this.papers.listInvoices(orderId)).at(-1);
    if (!last) {
      throw new NotFound(
        'Tu pedido todavía no tiene factura.',
        'INVOICE_NOT_FOUND',
      );
    }
    return this.papers.invoiceFile(orderId, last.id);
  }

  /** Sube el comprobante de un pago; VANTIA lo revisa y anota el abono. */
  async sendReceipt(
    accountId: string,
    orderId: string,
    file: { name: string; bytes: Buffer },
  ): Promise<MyReceipt> {
    await this.own(accountId, orderId);
    return toReceipt(await this.receipts.send(orderId, file));
  }

  /** Responde una cotización por el valor que vio: si ya es otro, lo mira de nuevo antes de responder. */
  async answerQuote(
    accountId: string,
    orderId: string,
    workId: string,
    { answer, amount }: { answer: 'ACCEPTED' | 'REJECTED'; amount: number },
  ): Promise<void> {
    const order = await this.own(accountId, orderId);
    if (order.cancellation) {
      throw new BusinessRuleViolation(
        'La orden está cancelada.',
        'ORDER_CANCELLED',
      );
    }
    const work = order.procedures.find((p) => p.id === workId);
    if (!work) {
      throw new NotFound('Ese trabajo no existe.', 'PROCEDURE_NOT_FOUND');
    }
    const quote = quoteOf(work, order.priority);
    if (!quote) {
      throw new BusinessRuleViolation(
        'Esa cotización no está esperando respuesta.',
        'QUOTE_NOT_WAITING',
      );
    }
    if (quote.amount !== amount) {
      throw new Conflict(
        'VANTIA cambió el valor de la cotización. Míralo de nuevo.',
        'QUOTE_CHANGED',
      );
    }
    if (
      answer === 'REJECTED' &&
      stateOf(await this.production.progress(), workId) !== 'RECEIVED'
    ) {
      throw new BusinessRuleViolation(
        'Ese trabajo ya se está haciendo. Escríbele a VANTIA.',
        'QUOTE_ALREADY_STARTED',
      );
    }
    await this.quoting.answer(
      { orderId, procedureId: workId, changedById: null },
      { answer },
    );
  }

  /** Todas, de a una página: el saldo se calcula y no se puede pedir ya sumado. */
  private async everyOrder(accountId: string): Promise<OrderView[]> {
    const { clientId } = await this.profiles.buyer(accountId);
    const orders: OrderView[] = [];
    for (;;) {
      const { items, total } = await this.orders.list({
        clientId,
        limit: ORDERS_AT_ONCE,
        offset: orders.length,
      });
      orders.push(...items);
      if (items.length === 0 || orders.length >= total) return orders;
    }
  }

  /** La de otro cliente no existe para él. */
  private async own(accountId: string, orderId: string): Promise<OrderView> {
    const { clientId } = await this.profiles.buyer(accountId);
    const { items } = await this.orders.list({
      clientId,
      ids: [orderId],
      limit: 1,
      offset: 0,
    });
    if (!items[0])
      throw new NotFound('El pedido no existe.', 'ORDER_NOT_FOUND');
    return items[0];
  }
}
