import { NotFound } from '../../../common/errors/domain-error.js';
import type { OrderRecord } from '../domain/order.js';
import { OrdersService, type CreateOrderInput } from './orders.service.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

/** Lista de clientes ficticia: uno activo y uno apagado. */
const clients = {
  findById: (id: string) =>
    Promise.resolve(
      id === 'active' || id === 'off'
        ? {
            id,
            name: 'Dra. Prueba',
            code: 'CD001',
            type: 'DOCTOR' as const,
            address: null,
            phone: null,
            active: id === 'active',
          }
        : null,
    ),
  findByName: () => Promise.resolve(null),
};

/** Un solo técnico activo. */
const technicians = {
  activeTechnicians: () => Promise.resolve([{ id: 'edgar', name: 'Edgar' }]),
  nameOf: () => Promise.resolve(null),
};

/** Lista de precios ficticia: solo la corona de doctor, a $100.000, hasta que una prueba la cambie. */
const list: Record<string, number> = {};
beforeEach(() => {
  list.Corona = 100_000;
});
const prices = {
  priceOf: (audience: string, name: string) =>
    Promise.resolve(audience === 'DOCTOR' ? (list[name] ?? null) : null),
};

const order = (
  number: string,
  over: Partial<OrderRecord> = {},
): OrderRecord => ({
  id: `id-${number}`,
  number,
  client: 'Clínica Demo',
  clientId: null,
  technicianId: null,
  area: 'LAB',
  priority: 'NORMAL',
  paymentStatus: null,
  receivedAt: new Date('2026-12-10T10:00:00Z'),
  missingInfo: null,
  cancellation: null,
  procedures: [
    {
      id: `p-${number}`,
      workType: 'Corona',
      pieces: 2,
      teeth: null,
      color: null,
      answers: null,
      authorization: 'AUTHORIZED',
    },
  ],
  ...over,
});

const page = { limit: 50, offset: 0 };

describe('OrdersService', () => {
  const service = (...rows: OrderRecord[]) =>
    new OrdersService(new InMemoryOrders(rows), clients, technicians, prices);

  it('shows an order with its procedures, its countable pieces and whether a quote is pending', async () => {
    const view = await service(
      order('00026', {
        paymentStatus: 'PARTIAL',
        procedures: [
          {
            id: 'a',
            workType: 'Corona',
            pieces: 2,
            teeth: null,
            color: null,
            answers: null,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'b',
            workType: 'Puente',
            pieces: 3,
            teeth: null,
            color: null,
            answers: null,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'c',
            workType: 'Carilla',
            pieces: 4,
            teeth: null,
            color: null,
            answers: null,
            authorization: 'REJECTED',
          },
        ],
      }),
    ).get('id-00026');
    expect(view).toEqual({
      id: 'id-00026',
      number: '00026',
      client: 'Clínica Demo',
      clientId: null,
      technicianId: null,
      area: 'LAB',
      priority: 'NORMAL',
      paymentStatus: 'PARTIAL',
      balance: {
        paid: 0,
        due: 0,
        toHalf: 0,
        toReturn: 0,
        totalIsFinal: false,
        reported: true,
      },
      receivedAt: '2026-12-10T10:00:00.000Z',
      fromCatalog: false,
      dueDate: '2026-12-15', // jueves + 3 días hábiles
      missingInfo: null,
      cancellation: null,
      procedures: [
        {
          id: 'a',
          workType: 'Corona',
          pieces: 2,
          teeth: null,
          color: null,
          answers: null,
          details: null,
          authorization: 'AUTHORIZED',
          price: {
            status: 'NO_PRICE',
            units: 2,
            unitPrice: null,
            amount: null,
          },
          quote: null,
        },
        {
          id: 'b',
          workType: 'Puente',
          pieces: 3,
          teeth: null,
          color: null,
          answers: null,
          details: null,
          authorization: 'PENDING_QUOTE',
          price: {
            status: 'TO_QUOTE',
            units: 3,
            unitPrice: null,
            amount: null,
          },
          quote: 'NEEDS_VALUE',
        },
        {
          id: 'c',
          workType: 'Carilla',
          pieces: 4,
          teeth: null,
          color: null,
          answers: null,
          details: null,
          authorization: 'REJECTED',
          price: {
            status: 'NO_PRICE',
            units: 4,
            unitPrice: null,
            amount: null,
          },
          quote: null,
        },
      ],
      pricing: {
        subtotal: 0,
        prime: 0,
        discount: null,
        total: 0,
        toQuote: 1,
        unpriced: 1, // el rechazado no se cobra
      },
      countablePieces: 5, // el rechazado sale del conteo
      pendingQuote: true,
    });
  });

  it('reports an unknown order as not found', async () => {
    await expect(service().get('nope')).rejects.toBeInstanceOf(NotFound);
  });

  it('finds a lettered order by number whatever the case Camila types', async () => {
    const s = service(order('D001'), order('T001'), order('00001'));
    const found = await s.list({ limit: 50, offset: 0, number: 'd00' });
    expect(found.items.map((o) => o.number)).toEqual(['D001']);
  });

  it('filters by area, priority, authorization, number and client', async () => {
    const s = service(
      order('00001', { area: 'CLINIC', client: 'Dental Sur' }),
      order('00002', { priority: 'PRIME' }),
      order('00003', {
        procedures: [
          {
            id: 'x',
            workType: 'Puente',
            pieces: 1,
            teeth: null,
            color: null,
            answers: null,
            authorization: 'PENDING_QUOTE',
          },
        ],
      }),
    );
    const numbers = async (filter: object) =>
      (await s.list({ ...page, ...filter })).items.map((o) => o.number).sort();
    expect(await numbers({ area: 'CLINIC' })).toEqual(['00001']);
    expect(await numbers({ priority: 'PRIME' })).toEqual(['00002']);
    expect(await numbers({ authorization: 'PENDING_QUOTE' })).toEqual([
      '00003',
    ]);
    expect(await numbers({ number: '0002' })).toEqual(['00002']);
    expect(await numbers({ client: 'dental' })).toEqual(['00001']);
    expect(await numbers({})).toEqual(['00001', '00002', '00003']);
  });

  it('lists the newest first and paginates with the total', async () => {
    const s = service(
      order('00001', { receivedAt: new Date('2026-12-01T00:00:00Z') }),
      order('00002', { receivedAt: new Date('2026-12-03T00:00:00Z') }),
      order('00003', { receivedAt: new Date('2026-12-02T00:00:00Z') }),
    );
    const first = await s.list({ limit: 2, offset: 0 });
    expect(first.items.map((o) => o.number)).toEqual(['00002', '00003']);
    expect(first.total).toBe(3);
    expect(
      (await s.list({ limit: 2, offset: 2 })).items.map((o) => o.number),
    ).toEqual(['00001']);
  });

  it('by urgency: Prime first, then the oldest (the earliest due date first)', async () => {
    const s = service(
      order('00001', { receivedAt: new Date('2026-12-01T00:00:00Z') }),
      order('00002', {
        priority: 'PRIME',
        receivedAt: new Date('2026-12-03T00:00:00Z'),
      }),
      order('00003', { receivedAt: new Date('2026-11-28T00:00:00Z') }),
      order('00004', {
        priority: 'PRIME',
        receivedAt: new Date('2026-12-02T00:00:00Z'),
      }),
    );
    const { items } = await s.list({ ...page, sort: 'urgency' });
    expect(items.map((o) => o.number)).toEqual([
      '00004',
      '00002',
      '00003',
      '00001',
    ]);
  });
});

describe('OrdersService.create', () => {
  const NOW = new Date('2026-12-11T15:00:00Z');
  const setup = (...rows: OrderRecord[]) => {
    const repo = new InMemoryOrders(rows);
    return {
      service: new OrdersService(repo, clients, technicians, prices, () => NOW),
      repo,
    };
  };
  const input = (over: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
    number: '26',
    client: '  Cliente   Demo ',
    area: 'CLINIC',
    procedures: [{ workType: ' Corona ', pieces: 2 }],
    ...over,
  });

  it('takes the name from the chosen client, and keeps the link', async () => {
    const view = await setup().service.create(
      input({ client: undefined, clientId: 'active' }),
    );
    expect(view).toMatchObject({ client: 'Dra. Prueba', clientId: 'active' });
    expect((await setup().service.create(input())).clientId).toBeNull();
  });

  it.each([
    ['nope', 'CLIENT_NOT_FOUND'],
    ['off', 'CLIENT_INACTIVE'],
  ])('refuses the client «%s» (%s)', async (clientId, code) => {
    await expect(
      setup().service.create(input({ client: undefined, clientId })),
    ).rejects.toMatchObject({ code });
  });

  it('keeps the teeth and color Camila types, cleaned, and leaves them null otherwise', async () => {
    const view = await setup().service.create(
      input({
        procedures: [
          {
            workType: 'Corona',
            pieces: 2,
            teeth: ' 22,23 ',
            color: 'VITA   B3',
          },
          { workType: 'Puente', pieces: 1 },
        ],
      }),
    );
    expect(view.procedures.map((p) => [p.teeth, p.color])).toEqual([
      ['22,23', 'VITA B3'],
      [null, null],
    ]);
  });

  it('creates an order with the chosen area, normal priority, authorized procedures and a five-digit number', async () => {
    const view = await setup().service.create(input());
    expect(view).toMatchObject({
      number: '00026',
      client: 'Cliente Demo',
      area: 'CLINIC',
      priority: 'NORMAL',
      paymentStatus: 'PENDING',
      receivedAt: '2026-12-11T15:00:00.000Z',
      countablePieces: 2,
      pendingQuote: false,
    });
    expect(view.procedures).toEqual([
      expect.objectContaining({
        workType: 'Corona',
        pieces: 2,
        teeth: null,
        color: null,
        answers: null,
        authorization: 'AUTHORIZED',
      }),
    ]);
  });

  it('keeps the priority Camila chooses', async () => {
    expect(
      (await setup().service.create(input({ priority: 'PRIME' }))).priority,
    ).toBe('PRIME');
  });

  it('rejects a number that is not one to five digits', async () => {
    for (const number of ['', 'JG', '123456', '0']) {
      await expect(
        setup().service.create(input({ number })),
      ).rejects.toMatchObject({ code: 'ORDER_NUMBER_INVALID' });
    }
  });

  it('leaves the client letters to the order script while its form is alive, so its counter never collides', async () => {
    for (const number of ['D001', 't45']) {
      await expect(
        setup().service.create(input({ number })),
      ).rejects.toMatchObject({ code: 'ORDER_NUMBER_RESERVED' });
    }
  });

  it('rejects a duplicate number even when written with other zeros', async () => {
    const { service } = setup(order('00026'));
    await expect(service.create(input({ number: '26' }))).rejects.toMatchObject(
      { code: 'ORDER_NUMBER_TAKEN' },
    );
    await expect(
      service.create(input({ number: '00026' })),
    ).rejects.toMatchObject({ code: 'ORDER_NUMBER_TAKEN' });
  });

  it('is findable after creation', async () => {
    const { service } = setup();
    const created = await service.create(input());
    expect((await service.get(created.id)).number).toBe('00026');
  });
});

describe('OrdersService.setAuthorization', () => {
  const NOW = new Date('2026-12-11T15:00:00Z');
  const twoProcedures = () =>
    order('00026', {
      paymentStatus: 'PAID',
      procedures: [
        {
          id: 'crown',
          workType: 'Corona',
          pieces: 2,
          teeth: null,
          color: null,
          answers: null,
          authorization: 'AUTHORIZED',
        },
        {
          id: 'bridge',
          workType: 'Puente',
          pieces: 3,
          teeth: null,
          color: null,
          answers: null,
          authorization: 'AUTHORIZED',
        },
      ],
    });
  const setup = () => {
    const repo = new InMemoryOrders([twoProcedures()]);
    return {
      service: new OrdersService(repo, clients, technicians, prices, () => NOW),
      repo,
    };
  };
  const stateOf = async (service: OrdersService, procedureId: string) =>
    (await service.get('id-00026')).procedures.find(
      (p) => p.id === procedureId,
    )!.authorization;

  it('the bridge waits for a quote while the crown keeps going', async () => {
    const { service } = setup();
    const view = await service.setAuthorization(
      'id-00026',
      'bridge',
      'PENDING_QUOTE',
      'camila',
    );
    expect(view.pendingQuote).toBe(true);
    expect(await stateOf(service, 'bridge')).toBe('PENDING_QUOTE');
    expect(await stateOf(service, 'crown')).toBe('AUTHORIZED'); // la corona no se toca
  });

  it('records from, to, who and when', async () => {
    const { service, repo } = setup();
    await service.setAuthorization('id-00026', 'bridge', 'REJECTED', 'camila');
    expect(repo.changes).toEqual([
      {
        orderId: 'id-00026',
        procedureId: 'bridge',
        from: 'AUTHORIZED',
        to: 'REJECTED',
        changedById: 'camila',
        at: NOW,
      },
    ]);
  });

  it('a rejected procedure leaves the count and the order can be closed without it', async () => {
    const { service } = setup();
    const view = await service.setAuthorization(
      'id-00026',
      'bridge',
      'REJECTED',
      'camila',
    );
    expect(view.countablePieces).toBe(2);
    expect(view.pendingQuote).toBe(false);
  });

  it('can be reverted: nothing is erased, every step is recorded', async () => {
    const { service, repo } = setup();
    await service.setAuthorization('id-00026', 'bridge', 'REJECTED', 'camila');
    const back = await service.setAuthorization(
      'id-00026',
      'bridge',
      'PENDING_QUOTE',
      'camila',
    );
    expect(back.countablePieces).toBe(5);
    await service.setAuthorization(
      'id-00026',
      'bridge',
      'AUTHORIZED',
      'camila',
    );
    expect(repo.changes.map((c) => `${c.from}>${c.to}`)).toEqual([
      'AUTHORIZED>REJECTED',
      'REJECTED>PENDING_QUOTE',
      'PENDING_QUOTE>AUTHORIZED',
    ]);
  });

  it('the payment status never moves with the authorization', async () => {
    const { service } = setup();
    expect(
      (
        await service.setAuthorization(
          'id-00026',
          'bridge',
          'PENDING_QUOTE',
          'camila',
        )
      ).paymentStatus,
    ).toBe('PAID');
  });

  it('refuses a no-op change, an unknown order and a procedure of another order', async () => {
    const { service, repo } = setup();
    await expect(
      service.setAuthorization('id-00026', 'bridge', 'AUTHORIZED', 'camila'),
    ).rejects.toMatchObject({ code: 'AUTHORIZATION_UNCHANGED' });
    await expect(
      service.setAuthorization('nope', 'bridge', 'REJECTED', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(
      service.setAuthorization('id-00026', 'other', 'REJECTED', 'camila'),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
    expect(repo.changes).toHaveLength(0);
  });
});

describe('OrdersService.changeArea', () => {
  const NOW = new Date('2026-12-11T15:00:00Z');
  const setup = () => {
    const repo = new InMemoryOrders([order('00026')]);
    return {
      service: new OrdersService(repo, clients, technicians, prices, () => NOW),
      repo,
    };
  };

  it('moves the order to the other area and records from, to, who and when', async () => {
    const { service, repo } = setup();
    expect(
      (await service.changeArea('id-00026', 'CLINIC', 'camila')).area,
    ).toBe('CLINIC');
    expect(repo.areaChanges).toEqual([
      {
        orderId: 'id-00026',
        from: 'LAB',
        to: 'CLINIC',
        changedById: 'camila',
        at: NOW,
      },
    ]);
    expect((await service.get('id-00026')).area).toBe('CLINIC'); // los reportes cuentan por el área vigente
  });

  it('can go back and forth, every change recorded and nothing else touched', async () => {
    const { service, repo } = setup();
    await service.changeArea('id-00026', 'CLINIC', 'camila');
    const back = await service.changeArea('id-00026', 'LAB', 'camila');
    expect(back).toMatchObject({
      area: 'LAB',
      priority: 'NORMAL',
      countablePieces: 2,
    });
    expect(repo.areaChanges.map((c) => `${c.from}>${c.to}`)).toEqual([
      'LAB>CLINIC',
      'CLINIC>LAB',
    ]);
  });

  it('refuses the same area and an unknown order, recording nothing', async () => {
    const { service, repo } = setup();
    await expect(
      service.changeArea('id-00026', 'LAB', 'camila'),
    ).rejects.toMatchObject({ code: 'AREA_UNCHANGED' });
    await expect(
      service.changeArea('nope', 'CLINIC', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
    expect(repo.areaChanges).toHaveLength(0);
  });
});

describe('OrdersService.setClient', () => {
  const setup = (over: Partial<OrderRecord> = {}) =>
    new OrdersService(
      new InMemoryOrders([order('00026', over)]),
      clients,
      technicians,
      prices,
    );

  it('joins the order with the client record and keeps the written name', async () => {
    const view = await setup().setClient('id-00026', 'active');
    expect(view).toMatchObject({ clientId: 'active', client: 'Clínica Demo' });
  });

  it('takes the name of the new record when it came from another one', async () => {
    const view = await setup({ clientId: 'other' }).setClient(
      'id-00026',
      'active',
    );
    expect(view).toMatchObject({ clientId: 'active', client: 'Dra. Prueba' });
  });

  it('rejects the same client, one turned off, and what does not exist', async () => {
    const code = (c: string) => ({ code: c });
    await expect(
      setup({ clientId: 'active' }).setClient('id-00026', 'active'),
    ).rejects.toMatchObject(code('CLIENT_UNCHANGED'));
    await expect(setup().setClient('id-00026', 'off')).rejects.toMatchObject(
      code('CLIENT_INACTIVE'),
    );
    await expect(setup().setClient('id-00026', 'nope')).rejects.toMatchObject(
      code('CLIENT_NOT_FOUND'),
    );
    await expect(setup().setClient('nope', 'active')).rejects.toMatchObject(
      code('ORDER_NOT_FOUND'),
    );
  });
});

describe('OrdersService.list by client and dates', () => {
  it('filters by client record and by whole lab days', async () => {
    const at = (iso: string) => ({ receivedAt: new Date(iso) });
    const service = new OrdersService(
      new InMemoryOrders([
        order('00001', { clientId: 'c1', ...at('2026-12-10T04:59:00Z') }), // 9 dic, 23:59 en Bogotá
        order('00002', { clientId: 'c1', ...at('2026-12-10T05:00:00Z') }),
        order('00003', { clientId: 'c1', ...at('2026-12-12T04:59:00Z') }), // 11 dic, 23:59
        order('00004', { clientId: 'c2', ...at('2026-12-10T15:00:00Z') }),
      ]),
      clients,
      technicians,
      prices,
    );
    const { items } = await service.list({
      ...page,
      clientId: 'c1',
      from: '2026-12-10',
      to: '2026-12-11',
    });
    expect(items.map((o) => o.number)).toEqual(['00003', '00002']);
  });
});

describe('OrdersService due date', () => {
  const view = (
    priority: 'NORMAL' | 'PRIME',
    receivedAt: string,
    timeZone?: string,
  ) =>
    new OrdersService(
      new InMemoryOrders([
        order('00026', { priority, receivedAt: new Date(receivedAt) }),
      ]),
      clients,
      technicians,
      prices,
      () => new Date(),
      timeZone,
    ).get('id-00026');

  it('Normal is three business days, Prime one, skipping the weekend', async () => {
    expect((await view('NORMAL', '2026-12-11T15:00:00Z')).dueDate).toBe(
      '2026-12-16',
    );
    expect((await view('PRIME', '2026-12-11T15:00:00Z')).dueDate).toBe(
      '2026-12-14',
    );
  });

  it('counts the day of reception in the laboratory time zone', async () => {
    expect((await view('PRIME', '2026-12-11T03:00:00Z')).dueDate).toBe(
      '2026-12-11',
    );
    expect((await view('PRIME', '2026-12-11T03:00:00Z', 'UTC')).dueDate).toBe(
      '2026-12-14',
    );
  });
});

describe('OrdersService order status (missing information and cancellation)', () => {
  const NOW = new Date('2026-12-22T15:00:00Z');
  const setup = (...rows: OrderRecord[]) => {
    const repo = new InMemoryOrders(rows.length ? rows : [order('D045')]);
    return {
      service: new OrdersService(repo, clients, technicians, prices, () => NOW),
      repo,
    };
  };

  it('a new order has nothing missing and is not cancelled', async () => {
    expect(await setup().service.get('id-D045')).toMatchObject({
      missingInfo: null,
      cancellation: null,
    });
  });

  it('Camila marks what is missing, cleaned, and can update it and clear it', async () => {
    const { service, repo } = setup();
    expect(
      (
        await service.markMissingInfo(
          'id-D045',
          '  falta el STL  del 22 ',
          'camila',
        )
      ).missingInfo,
    ).toBe('falta el STL del 22');
    expect(
      (await service.markMissingInfo('id-D045', 'falta el color', 'camila'))
        .missingInfo,
    ).toBe('falta el color');
    expect(
      (await service.clearMissingInfo('id-D045', 'camila')).missingInfo,
    ).toBeNull();
    expect(repo.statusChanges.map((c) => [c.event, c.note])).toEqual([
      ['MISSING_INFO_MARKED', 'falta el STL del 22'],
      ['MISSING_INFO_MARKED', 'falta el color'],
      ['MISSING_INFO_CLEARED', null],
    ]);
  });

  it('refuses an empty note, clearing what is not marked and an unknown order', async () => {
    const { service } = setup();
    await expect(
      service.markMissingInfo('id-D045', ' x ', 'camila'),
    ).rejects.toMatchObject({ code: 'STATUS_NOTE_INVALID' });
    await expect(
      service.clearMissingInfo('id-D045', 'camila'),
    ).rejects.toMatchObject({ code: 'MISSING_INFO_NOT_SET' });
    await expect(
      service.markMissingInfo('nope', 'falta el STL', 'camila'),
    ).rejects.toBeInstanceOf(NotFound);
  });

  it('cancels with a reason, who and when, keeps the number and leaves everything else as it was', async () => {
    const { service, repo } = setup();
    const view = await service.cancel(
      'id-D045',
      'El doctor desistió',
      'camila',
    );
    expect(view).toMatchObject({
      number: 'D045',
      cancellation: { at: NOW.toISOString(), reason: 'El doctor desistió' },
    });
    expect(view.procedures[0].authorization).toBe('AUTHORIZED');
    expect(repo.statusChanges.at(-1)).toMatchObject({
      event: 'CANCELLED',
      note: 'El doctor desistió',
      changedById: 'camila',
      at: NOW,
    });
  });

  it('cancels only once, needs a reason and reopens with a reason', async () => {
    const { service, repo } = setup();
    await expect(service.cancel('id-D045', '', 'camila')).rejects.toMatchObject(
      { code: 'STATUS_NOTE_INVALID' },
    );
    await expect(
      service.reopen('id-D045', 'Fue un error', 'camila'),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_CANCELLED' });
    await service.cancel('id-D045', 'El doctor desistió', 'camila');
    await expect(
      service.cancel('id-D045', 'Otra vez', 'camila'),
    ).rejects.toMatchObject({ code: 'ORDER_ALREADY_CANCELLED' });
    expect(
      (await service.reopen('id-D045', 'Fue un error', 'camila')).cancellation,
    ).toBeNull();
    expect(repo.statusChanges.at(-1)).toMatchObject({
      event: 'REOPENED',
      note: 'Fue un error',
    });
  });

  it('does not mark missing information on a cancelled order', async () => {
    const { service } = setup();
    await service.cancel('id-D045', 'El doctor desistió', 'camila');
    await expect(
      service.markMissingInfo('id-D045', 'falta el STL', 'camila'),
    ).rejects.toMatchObject({ code: 'ORDER_CANCELLED' });
  });
});

describe('OrdersService prices', () => {
  const setup = async (over: Partial<CreateOrderInput> = {}) => {
    const service = new OrdersService(
      new InMemoryOrders(),
      clients,
      technicians,
      prices,
    );
    const view = await service.create({
      number: '26',
      clientId: 'active',
      area: 'LAB',
      procedures: [{ workType: 'Corona', pieces: 1, teeth: '11,12,13' }],
      ...over,
    });
    return { service, view, work: view.procedures[0]!.id };
  };
  const first = (view: { procedures: { price: unknown }[] }) =>
    view.procedures[0]!.price;

  it('takes the price of the client list that day and keeps it when the catalog changes', async () => {
    const { service, view } = await setup();
    expect(first(view)).toEqual({
      status: 'PRICED',
      units: 3,
      unitPrice: 100_000,
      amount: 300_000,
    });
    list.Corona = 150_000;
    expect((await service.get(view.id)).pricing.total).toBe(300_000);
  });

  it('leaves to quote what is not in the catalog: that work waits and the others go on', async () => {
    const { view } = await setup({
      procedures: [
        { workType: 'Algo especial', pieces: 1 },
        { workType: 'Corona', pieces: 1 },
      ],
    });
    expect(view.procedures).toMatchObject([
      {
        price: { status: 'TO_QUOTE' },
        authorization: 'PENDING_QUOTE',
        quote: 'NEEDS_VALUE',
      },
      { authorization: 'AUTHORIZED', quote: null },
    ]);
  });

  it('a work changed to a product to quote waits, unless it is already being made', async () => {
    const special = { workType: 'Algo especial', pieces: 1 };
    const { service, view, work } = await setup();
    const waiting = await service.editWork(view.id, work, special, null);
    expect(waiting.procedures[0]!.authorization).toBe('PENDING_QUOTE');
    const priced = await service.editWork(
      view.id,
      work,
      { workType: 'Corona', pieces: 1 },
      null,
    );
    expect(priced.procedures[0]!.authorization).toBe('AUTHORIZED');
    const started = await service.editWork(view.id, work, special, new Date(0));
    expect(started).toMatchObject({
      pendingQuote: true,
      procedures: [{ authorization: 'AUTHORIZED', quote: 'NEEDS_VALUE' }],
    });
  });

  it('a work to quote is not authorized by hand: its quote has to be answered', async () => {
    const { service, view, work } = await setup({
      procedures: [{ workType: 'Algo especial', pieces: 1 }],
    });
    await expect(
      service.setAuthorization(view.id, work, 'AUTHORIZED', 'camila'),
    ).rejects.toMatchObject({ code: 'QUOTE_NOT_ANSWERED' });
  });

  it('lists the orders that wait for a quote, without the cancelled ones', async () => {
    const { service, view } = await setup({
      procedures: [{ workType: 'Algo especial', pieces: 1 }],
    });
    const waiting = async () =>
      (await service.list({ ...page, quote: 'WAITING' })).total;
    expect(await waiting()).toBe(1);
    await service.cancel(view.id, 'Ya no lo quiere', 'camila');
    expect(await waiting()).toBe(0);
  });

  it('puts no price when the client list is unknown', async () => {
    const { view } = await setup({ clientId: undefined, client: 'Alguien' });
    expect(first(view)).toMatchObject({ status: 'NO_PRICE' });
  });

  it('uses the letter of the number when the order has no client record', async () => {
    const service = new OrdersService(
      new InMemoryOrders([order('D001')]),
      clients,
      technicians,
      prices,
    );
    const view = await service.addWork('id-D001', {
      workType: 'Corona',
      pieces: 1,
    });
    expect(view.procedures[1]!.price).toMatchObject({ unitPrice: 100_000 });
  });

  it('changing teeth, pieces or color keeps the price; changing the product takes the one of today', async () => {
    const { service, view, work } = await setup();
    list.Corona = 150_000;
    list.Carilla = 80_000;
    const edited = await service.editWork(
      view.id,
      work,
      { workType: 'Corona', pieces: 1, teeth: '11,12' },
      null,
    );
    expect(first(edited)).toMatchObject({ unitPrice: 100_000, units: 2 });
    const swapped = await service.editWork(
      view.id,
      work,
      { workType: 'Carilla', pieces: 1, teeth: '11,12' },
      null,
    );
    expect(first(swapped)).toMatchObject({ unitPrice: 80_000, units: 2 });
  });

  it('a corrected quantity stays when only the color changes and goes away with new teeth', async () => {
    const { service, view, work } = await setup();
    const corrected = await service.setUnits(view.id, work, 5);
    expect(first(corrected)).toMatchObject({ units: 5, amount: 500_000 });
    const teeth = { workType: 'Corona', pieces: 1, teeth: '11,12,13' };
    const color = await service.editWork(
      view.id,
      work,
      { ...teeth, color: 'A1' },
      null,
    );
    expect(first(color)).toMatchObject({ units: 5 });
    const newTeeth = await service.editWork(
      view.id,
      work,
      { ...teeth, teeth: '11', color: 'A1' },
      null,
    );
    expect(first(newTeeth)).toMatchObject({ units: 1 });
  });

  it('goes back to the calculated quantity and rejects one that changes nothing', async () => {
    const { service, view, work } = await setup();
    await expect(service.setUnits(view.id, work, 3)).rejects.toMatchObject({
      code: 'UNITS_UNCHANGED',
    });
    await service.setUnits(view.id, work, 5);
    expect(first(await service.setUnits(view.id, work, null))).toMatchObject({
      units: 3,
    });
  });

  it('sets the price of a work that has none, only once', async () => {
    const service = new OrdersService(
      new InMemoryOrders([order('00026')]),
      clients,
      technicians,
      prices,
    );
    const old = await service.get('id-00026');
    const { id } = old.procedures[0]!;
    expect(first(old)).toMatchObject({ status: 'NO_PRICE' });
    const priced = await service.setMissingPrice(old.id, id, 90_000);
    expect(first(priced)).toMatchObject({
      status: 'PRICED',
      unitPrice: 90_000,
    });
    await expect(
      service.setMissingPrice(old.id, id, 80_000),
    ).rejects.toMatchObject({ code: 'PRICE_ALREADY_SET' });
  });

  it('takes a discount with its reason, and removes it', async () => {
    const { service, view } = await setup({ priority: 'PRIME' });
    const off = await service.setDiscount(view.id, 30_000, '  Hubo  demora ');
    expect(off.pricing).toMatchObject({
      total: 360_000,
      discount: { amount: 30_000, reason: 'Hubo demora' },
    });
    expect((await service.removeDiscount(view.id)).pricing.total).toBe(390_000);
    await expect(service.removeDiscount(view.id)).rejects.toMatchObject({
      code: 'NO_DISCOUNT',
    });
  });

  it('rejects a discount without a reason or higher than the order', async () => {
    const { service, view } = await setup();
    await expect(service.setDiscount(view.id, 1000, ' ')).rejects.toMatchObject(
      { code: 'DISCOUNT_REASON_INVALID' },
    );
    await expect(
      service.setDiscount(view.id, 300_001, 'Demora'),
    ).rejects.toMatchObject({ code: 'DISCOUNT_TOO_HIGH' });
  });
});
