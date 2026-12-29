import type { TechniciansLookup } from '../../users/index.js';
import { autoUnits, NO_CHARGE } from '../domain/order-price.js';
import { colorsOf } from '../domain/work-answers.js';
import { letterOf } from '../domain/order-number.js';
import { defaultTechnician } from './default-technician.js';
import type { OrderIntake, PlacedOrder, PlacedWork } from './order-intake.js';
import type { OrderRepository } from './order-repository.js';
import type { OrderRequestService } from './order-request.service.js';
import { toView } from './order-view.js';

const toProcedure = ({ unitPrice, ...work }: PlacedWork) => {
  // Dos apoyos en un diente se cobran dos: contar los dientes diría uno.
  const units = work.pieces * colorsOf(work.answers);
  return {
    ...work,
    charge: {
      ...NO_CHARGE,
      unitPrice,
      toQuote: unitPrice === null,
      units: autoUnits(work) === units ? null : units,
    },
  };
};

/** Pedidos del catálogo: entran como cualquier orden de laboratorio y nada las detiene. */
export class OrderIntakeService implements OrderIntake {
  constructor(
    private readonly orders: OrderRepository,
    private readonly requests: Pick<OrderRequestService, 'addFile'>,
    private readonly technicians: TechniciansLookup,
    private readonly timeZone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async place({ client, works, accountId, ...order }: PlacedOrder) {
    const { order: placed, isNew } = await this.orders.place({
      ...order,
      letter: letterOf(client.type),
      placedById: accountId,
      client: client.name,
      clientId: client.id,
      technicianId: await defaultTechnician(this.technicians),
      area: 'LAB',
      receivedAt: this.now(),
      procedures: works.map(toProcedure),
    });
    return { order: toView(placed, this.timeZone), isNew };
  }

  addFile(orderId: string, file: { name: string; bytes: Buffer }) {
    return this.requests.addFile(orderId, file, null);
  }
}
