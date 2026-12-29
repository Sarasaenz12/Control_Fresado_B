import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { ClientProfiles } from '../../client-accounts/index.js';
import type {
  OrderIntake,
  OrderPriority,
  OrdersLookup,
  OrderView,
  RequestDetails,
} from '../../orders/index.js';
import type { Mailer } from '../../../common/mail/mailer.js';
import type { LabProfileService, LabProfileView } from '../../billing/index.js';
import type { ProductShelf } from '../../products/index.js';
import { orderMail, type OrderMailInput } from './order-mail.js';
import {
  nextSteps,
  withCaseNote,
  type PendingCase,
  type ScanUse,
} from '../domain/next-steps.js';
import {
  needsIdentification,
  toWork,
  type OrderItem,
} from '../domain/order-item.js';

export interface SendOrderInput extends RequestDetails {
  /** Lo genera el catálogo, uno por pedido. */
  requestKey: string;
  items: OrderItem[];
  priority: OrderPriority;
  pendingCase: PendingCase | null;
  scanUse: ScanUse | null;
}

/** Lo que el cliente ve de su orden: nada de la producción ni de quién la hace. */
export interface ClientOrderView {
  id: string;
  number: string;
  dueDate: string;
  /** Pesos, con el recargo Prime. */
  total: number;
  /** Hay trabajos por cotizar: el total puede cambiar. */
  mayChange: boolean;
  /** Qué debe hacer o esperar ahora. */
  nextSteps: string[];
}

export type LabContactView = Pick<
  LabProfileView,
  'phone' | 'email' | 'address' | 'transferKey' | 'hasTransferQr'
>;

const toView = (order: OrderView, steps: string[]): ClientOrderView => ({
  id: order.id,
  number: order.number,
  dueDate: order.dueDate,
  total: order.pricing.total,
  mayChange: order.pricing.toQuote > 0,
  nextSteps: steps,
});

/** Los pedidos que un cliente envía desde el catálogo. Quién es lo dice su cuenta, nunca la petición. */
export class ClientOrdersService {
  constructor(
    private readonly profiles: Pick<ClientProfiles, 'buyer'>,
    private readonly products: Pick<ProductShelf, 'list'>,
    private readonly intake: OrderIntake,
    private readonly orders: Pick<OrdersLookup, 'findById'>,
    private readonly lab: Pick<LabProfileService, 'get' | 'image'>,
    private readonly mailer: Mailer,
    /** Dirección pública de la imagen del código QR. */
    private readonly qrUrl: string,
    private readonly onMailError: (error: unknown) => void,
  ) {}

  async send(
    accountId: string,
    {
      items,
      requestKey,
      priority,
      pendingCase,
      scanUse,
      ...request
    }: SendOrderInput,
  ): Promise<ClientOrderView> {
    const { clientId, email, name, type } =
      await this.profiles.buyer(accountId);
    const shelf = new Map((await this.products.list()).map((p) => [p.id, p]));
    const products = items.map((item) => shelf.get(item.productId));
    if (needsIdentification(products) && !request.patient?.identification) {
      throw new BusinessRuleViolation(
        'Para el escaneo al paciente escribe su número de identificación.',
        'PATIENT_IDENTIFICATION_REQUIRED',
      );
    }
    let priceChanged = false;
    const works = items.map((item, i) => {
      const result = toWork(item, products[i], type);
      if (!result.ok)
        throw new BusinessRuleViolation(result.message, result.code);
      priceChanged ||= result.priceChanged;
      return result.work;
    });
    // El cliente acepta un total: si ya no es ese, lo ve de nuevo antes de enviar.
    if (priceChanged) {
      throw new Conflict(
        'Los precios cambiaron mientras armabas tu pedido. Revísalo y vuelve a enviarlo.',
        'PRICES_CHANGED',
      );
    }
    // Antes de crear la orden: después ya no puede fallar nada.
    const lab = await this.lab.get();
    const { order, isNew } = await this.intake.place({
      requestKey,
      accountId,
      client: { id: clientId, name, type },
      priority,
      works,
      request: {
        ...request,
        observations: withCaseNote(request.observations, pendingCase, scanUse),
      },
    });
    const steps = nextSteps({
      works: products.flatMap((product, i) =>
        product
          ? [{ questions: product.questions, answers: items[i].answers }]
          : [],
      ),
      pendingCase,
      address: lab.address,
    });
    if (isNew) {
      await this.mail({
        to: email,
        order,
        steps,
        lab,
        paymentMethod: request.paymentMethod,
      });
    }
    return toView(order, steps);
  }

  /** Contacto de VANTIA y a dónde transferir, para mostrarlos al terminar el pedido. */
  async contact(): Promise<LabContactView> {
    const { phone, email, address, transferKey, hasTransferQr } =
      await this.lab.get();
    return { phone, email, address, transferKey, hasTransferQr };
  }

  transferQr() {
    return this.lab.image('transferQr');
  }

  /** La orden ya entró: si el correo falla, el cliente tiene los mismos datos en pantalla. */
  private async mail(input: Omit<OrderMailInput, 'qrUrl'>) {
    try {
      await this.mailer.send(orderMail({ ...input, qrUrl: this.qrUrl }));
    } catch (error) {
      this.onMailError(error);
    }
  }

  async addFile(
    accountId: string,
    orderId: string,
    file: { name: string; bytes: Buffer },
  ) {
    const { clientId } = await this.profiles.buyer(accountId);
    const order = await this.orders.findById(orderId);
    // La de otro cliente no existe para él.
    if (order?.clientId !== clientId)
      throw new NotFound('El pedido no existe.', 'ORDER_NOT_FOUND');
    const { id, name } = await this.intake.addFile(orderId, file);
    return { id, name };
  }
}
