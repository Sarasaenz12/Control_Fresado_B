import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { NO_CHARGE } from '../domain/order-price.js';
import { normalizeStatusNote } from '../domain/order-status.js';
import type { ProcedureRecord } from '../domain/order.js';
import {
  answerQuote,
  valueQuote,
  type QuoteAnswer,
  type QuoteResult,
} from '../domain/quote.js';
import { describeWork } from '../domain/work-edit.js';
import { editableOrder, workOf } from './order-access.js';
import { OrderQuotes, type QuoteTarget } from './order-quotes.js';
import type { OrderRepository } from './order-repository.js';
import { toView } from './order-view.js';

/** Un motivo escrito debe servir; sin motivo, el dominio decide si hacía falta. */
function readReason(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const reason = normalizeStatusNote(raw);
  if (reason === null) {
    throw new BusinessRuleViolation(
      'Escribe el motivo, de 3 a 200 caracteres.',
      'QUOTE_REASON_INVALID',
    );
  }
  return reason;
}

/** Recepción o Camila escriben el valor de una cotización y anotan la respuesta del cliente. */
export class OrderQuotesService extends OrderQuotes {
  constructor(
    private readonly orders: OrderRepository,
    /** Zona horaria del laboratorio: de ella depende la fecha comprometida que devuelve la orden. */
    private readonly timeZone: string = 'America/Bogota',
    private readonly now: () => Date = () => new Date(),
  ) {
    super();
  }

  async setValue(
    target: QuoteTarget,
    input: { unitPrice: number; reason?: string },
  ) {
    const reason = readReason(input.reason);
    return this.change(target, reason, null, (work) =>
      valueQuote(work, {
        unitPrice: input.unitPrice,
        reason,
        started: target.started,
      }),
    );
  }

  async answer(
    target: QuoteTarget,
    input: { answer: QuoteAnswer; reason?: string },
  ) {
    const reason = readReason(input.reason);
    return this.change(target, reason, input.answer, (work) =>
      answerQuote(work, {
        answer: input.answer,
        reason,
        started: target.started,
      }),
    );
  }

  private async change(
    { orderId, procedureId, changedById }: QuoteTarget,
    reason: string | null,
    answer: QuoteAnswer | null,
    decide: (work: ProcedureRecord) => QuoteResult,
  ) {
    const work = workOf(await editableOrder(this.orders, orderId), procedureId);
    const result = decide(work);
    if (!result.ok) {
      throw new BusinessRuleViolation(result.message, result.code);
    }
    const { authorization, charge } = result;
    return toView(
      await this.orders.changeQuote({
        orderId,
        procedureId,
        work: describeWork(work),
        from: {
          authorization: work.authorization,
          charge: work.charge ?? NO_CHARGE,
        },
        to: { authorization, charge },
        answer,
        reason,
        changedById,
        at: this.now(),
      }),
      this.timeZone,
    );
  }
}
