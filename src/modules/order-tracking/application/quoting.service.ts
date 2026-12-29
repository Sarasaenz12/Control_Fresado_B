import type {
  AnswerQuoteDto,
  OrderQuotes,
  SetQuoteDto,
} from '../../orders/index.js';
import type { ProductionLookup } from '../../production/index.js';

/** Qué trabajo se cotiza y quién lo hace. */
export interface QuotedWork {
  orderId: string;
  procedureId: string;
  /** null = responde el cliente desde el catálogo. */
  changedById: string | null;
}

/** Cotizar un trabajo sabiendo si ya se empezó: lo que está en producción no se detiene. */
export class QuotingService {
  constructor(
    private readonly quotes: OrderQuotes,
    private readonly production: ProductionLookup,
  ) {}

  async setValue(work: QuotedWork, input: SetQuoteDto) {
    return this.quotes.setValue(await this.target(work), input);
  }

  async answer(work: QuotedWork, input: AnswerQuoteDto) {
    return this.quotes.answer(await this.target(work), input);
  }

  private async target(work: QuotedWork) {
    const state = (await this.production.progress()).get(
      work.procedureId,
    )?.state;
    return { ...work, started: state !== undefined && state !== 'RECEIVED' };
  }
}
