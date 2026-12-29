import { OrderIntakeService } from './order-intake.service.js';
import type { PlacedOrder, PlacedWork } from './order-intake.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

const work = (over: Partial<PlacedWork> = {}): PlacedWork => ({
  workType: 'Corona',
  pieces: 2,
  teeth: '11,21',
  color: 'VITA A2',
  answers: { mounting: 'TOOTH' },
  unitPrice: 100_000,
  ...over,
});
const placed = (over: Partial<PlacedOrder> = {}): PlacedOrder => ({
  requestKey: 'k1',
  accountId: 'account',
  client: { id: 'c1', name: 'Dra. Prueba', type: 'DOCTOR' },
  priority: 'PRIME',
  works: [work()],
  request: {
    observations: null,
    paymentMethod: 'TRANSFER',
    patient: { name: 'Paciente Demo', identification: null },
  },
  ...over,
});

const setup = () => {
  const orders = new InMemoryOrders();
  const addFile = vi.fn();
  const service = new OrderIntakeService(
    orders,
    { addFile },
    {
      activeTechnicians: () => Promise.resolve([{ id: 'edgar', name: 'E' }]),
      nameOf: () => Promise.resolve(null),
    },
    'America/Bogota',
    () => new Date('2026-12-28T15:00:00Z'), // lunes
  );
  return { orders, service, addFile };
};

describe('OrderIntakeService', () => {
  it('places a laboratory order, assigned and authorized, with the next number of the client type', async () => {
    const { service } = setup();
    expect((await service.place(placed())).order).toMatchObject({
      number: 'D001',
      client: 'Dra. Prueba',
      clientId: 'c1',
      technicianId: 'edgar',
      area: 'LAB',
      fromCatalog: true,
      dueDate: '2026-12-29',
      procedures: [{ authorization: 'AUTHORIZED', details: 'Sobre diente' }],
      pricing: { subtotal: 200_000, prime: 60_000, total: 260_000 },
    });
    const technician = {
      ...placed().client,
      type: 'DENTAL_TECHNICIAN',
    } as const;
    expect(
      (await service.place(placed({ requestKey: 'k2', client: technician })))
        .order.number,
    ).toBe('T001');
  });

  it('sending the same order twice is one order', async () => {
    const { service, orders } = setup();
    const first = await service.place(placed());
    const again = await service.place(placed());
    expect([first.isNew, again.isNew]).toEqual([true, false]);
    expect(again.order.id).toBe(first.order.id);
    expect(await orders.listAll()).toHaveLength(1);
  });

  it('charges two supports on one tooth as two, and waits for a value on what has no price', async () => {
    const { service } = setup();
    const { order } = await service.place(
      placed({
        priority: 'NORMAL',
        works: [
          work({ teeth: '12', pieces: 2, unitPrice: 70_000 }),
          work({ teeth: null, pieces: 1, unitPrice: null }),
        ],
      }),
    );
    expect(order.pricing).toMatchObject({ total: 140_000, toQuote: 1 });
    expect(order.procedures[1].quote).toBe('NEEDS_VALUE');
  });

  it('a file from the client has no worker behind it', async () => {
    const { service, addFile } = setup();
    const file = { name: 'a.stl', bytes: Buffer.from('x') };
    await service.addFile('o1', file);
    expect(addFile).toHaveBeenCalledWith('o1', file, null);
  });

  it('charges a two-color abutment once per color', async () => {
    const { service } = setup();
    const answers = { anodizing: '17 · Cian', secondAnodizing: '3 · Oro' };
    const { order } = await service.place(
      placed({ priority: 'NORMAL', works: [work({ color: null, answers })] }),
    );
    expect(order.pricing.total).toBe(400_000);
    expect(order.procedures[0]).toMatchObject({ pieces: 2 });
  });
});
