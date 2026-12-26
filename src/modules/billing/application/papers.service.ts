import { randomUUID } from 'node:crypto';
import { NotFound } from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import { localDay } from '../../../common/time/day-range.js';
import type { ClientsLookup } from '../../clients/index.js';
import { editableOrder, type OrdersLookup } from '../../orders/index.js';
import type { BillingRepository, InvoiceRecord } from './billing-repository.js';
import type { LabProfileService } from './lab-profile.service.js';
import { orderPaper, type OrderPaper } from './order-paper.js';
import type { PaperRenderer } from './paper-renderer.js';

export interface InvoiceView {
  id: string;
  version: number;
  /** Total que se le dijo al cliente, en pesos. */
  total: number;
  mayChange: boolean;
  issuedBy: string;
  /** ISO 8601. */
  issuedAt: string;
}

export interface PaperFile {
  name: string;
  bytes: Buffer;
}

const toView = (i: InvoiceRecord): InvoiceView => ({
  id: i.id,
  version: i.version,
  total: i.total,
  mayChange: i.mayChange,
  issuedBy: i.issuedBy,
  issuedAt: i.issuedAt.toISOString(),
});

/**
 * Los tres papeles de una orden. La factura se guarda tal como salió, porque es lo que se le dijo al cliente; los dos
 * tickets son de uso interno y se dibujan cada vez con la orden como está.
 */
export class PapersService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly orders: OrdersLookup,
    private readonly clients: ClientsLookup,
    private readonly lab: LabProfileService,
    private readonly storage: FileStorage,
    private readonly renderer: PaperRenderer,
    private readonly timeZone: string = 'America/Bogota',
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listInvoices(orderId: string): Promise<InvoiceView[]> {
    await this.numberOf(orderId);
    return (await this.repository.listInvoices(orderId)).map(toView);
  }

  async issueInvoice(
    orderId: string,
    issuedById: string,
  ): Promise<InvoiceView> {
    const paper = await this.paperOf(orderId);
    const issuedAt = this.now();
    const version =
      ((await this.repository.listInvoices(orderId)).at(-1)?.version ?? 0) + 1;
    const bytes = await this.renderer.invoice(paper, await this.lab.header(), {
      version,
      issuedOn: localDay(issuedAt, this.timeZone),
    });
    const fileKey = randomUUID();
    await this.storage.save(fileKey, bytes);
    try {
      return toView(
        await this.repository.addInvoice({
          orderId,
          version,
          total: paper.pricing.total,
          mayChange: paper.mayChange,
          issuedById,
          issuedAt,
          fileKey,
        }),
      );
    } catch (error) {
      await this.storage.remove(fileKey); // no dejar un archivo huérfano
      throw error;
    }
  }

  async invoiceFile(orderId: string, invoiceId: string): Promise<PaperFile> {
    const number = await this.numberOf(orderId);
    const invoice = (await this.repository.listInvoices(orderId)).find(
      (i) => i.id === invoiceId,
    );
    const bytes = invoice && (await this.storage.read(invoice.fileKey));
    if (!invoice || !bytes) {
      throw new NotFound(
        'La factura no existe en esa orden.',
        'INVOICE_NOT_FOUND',
      );
    }
    const suffix = invoice.version === 1 ? '' : `-v${invoice.version}`;
    return { name: `Factura-${number}${suffix}.pdf`, bytes };
  }

  async priceTicket(orderId: string): Promise<PaperFile> {
    const paper = await this.paperOf(orderId);
    return {
      name: `Ticket-precios-${paper.number}.pdf`,
      bytes: await this.renderer.priceTicket(paper, await this.lab.header()),
    };
  }

  async workOrder(orderId: string): Promise<PaperFile> {
    const paper = await this.paperOf(orderId);
    return {
      name: `Orden-trabajo-${paper.number}.pdf`,
      bytes: await this.renderer.workOrder(paper, await this.lab.header()),
    };
  }

  /** De una orden cancelada no sale ningún papel nuevo. */
  private async paperOf(orderId: string): Promise<OrderPaper> {
    const order = await editableOrder(this.orders, orderId);
    const client = order.clientId
      ? await this.clients.findById(order.clientId)
      : null;
    return orderPaper(order, client, this.timeZone);
  }

  private async numberOf(orderId: string): Promise<string> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return order.number;
  }
}
