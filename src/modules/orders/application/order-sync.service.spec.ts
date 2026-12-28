import {
  BusinessRuleViolation,
  Conflict,
  UpstreamUnavailable,
} from '../../../common/errors/domain-error.js';
import type { ClientsLookup } from '../../clients/index.js';
import type { OrderRecord } from '../domain/order.js';
import { type NewOrder } from './order-repository.js';
import { OrderSheetReader } from './order-sheet-reader.js';
import { OrderSyncService } from './order-sync.service.js';
import { InMemoryOrderRequests } from './testing/in-memory-order-requests.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

const HEADER = [
  'N° orden',
  'Fecha',
  'Prioridad',
  'Estado de pago',
  'Nombre del doctor / responsable',
  'Detalle de la orden',
];
const DETAIL =
  '2 x Carilla Resina Fresada (T1 · Resina Fresada · dientes 11-22) — $ 360.000';
const row = (
  number: string,
  date = '13/11/2026 16:09',
  over: Partial<Record<number, string>> = {},
) => {
  const cells = [number, date, 'Normal', 'Pendiente', 'Dra. Demo', DETAIL];
  Object.entries(over).forEach(([i, v]) => (cells[Number(i)] = v!));
  return cells;
};

class FakeReader extends OrderSheetReader {
  calls = 0;
  constructor(public table: string[][] | Error) {
    super();
  }
  read() {
    this.calls += 1;
    return this.table instanceof Error
      ? Promise.reject(this.table)
      : Promise.resolve(this.table);
  }
}

/** Un solo cliente registrado, doctora. */
const clients: ClientsLookup = {
  findById: () => Promise.resolve(null),
  findByName: (name, type) =>
    Promise.resolve(
      name === 'Dra. Registrada' && type !== 'DENTAL_TECHNICIAN'
        ? {
            id: 'c1',
            code: 'CD001',
            name,
            type: 'DOCTOR',
            address: null,
            phone: null,
            active: true,
          }
        : null,
    ),
};

const setup = (
  table: string[][] | Error,
  cutoff: string | null = '2026-11-01',
  repo = new InMemoryOrders(),
  technicians = [{ id: 'edgar', name: 'Edgar' }],
) => {
  const reader = new FakeReader(table);
  const requests = new InMemoryOrderRequests();
  return {
    service: new OrderSyncService(
      reader,
      repo,
      requests,
      clients,
      {
        activeTechnicians: () => Promise.resolve(technicians),
        nameOf: () => Promise.resolve(null),
      },
      'America/Bogota',
      cutoff,
    ),
    reader,
    repo,
    requests,
  };
};

describe('OrderSyncService', () => {
  it('keeps what the client asked for, and never overwrites what is already saved', async () => {
    const observed = (text: string) => [
      [...HEADER, 'Observaciones clínicas o técnicas'],
      [...row('D001'), text],
    ];
    const { service, repo, requests, reader } = setup(observed('Primera'));
    await service.sync();
    const { id } = (await repo.findByNumber('D001'))!;
    expect((await requests.find(id))?.observations).toBe('Primera');
    reader.table = observed('Segunda');
    await service.sync();
    expect((await requests.find(id))?.observations).toBe('Primera');
  });

  it('never writes on an order that came from the catalog, even with the same number', async () => {
    const { service, repo, requests } = setup([HEADER, row('D001')]);
    const { order: placed } = await repo.place({
      letter: 'D',
      requestKey: 'k1',
      placedById: 'account',
      request: { observations: null, paymentMethod: 'CASH', patient: null },
      client: 'Dr. Catálogo',
      area: 'LAB',
      priority: 'NORMAL',
      receivedAt: new Date('2026-12-28T15:00:00Z'),
      procedures: [],
    });
    expect((await service.sync()).skipped).toEqual([
      { number: 'D001', reason: 'NUMBER_TAKEN_BY_CATALOG' },
    ]);
    expect((await repo.findById(placed.id))?.paymentStatus).toBeNull();
    expect(await requests.find(placed.id)).toBeNull();
  });

  it('assigns new orders to the only technician; with two they wait for reception', async () => {
    const edgar = { id: 'edgar', name: 'Edgar' };
    const assigned = async (technicians: (typeof edgar)[]) => {
      const { service, repo } = setup(
        [HEADER, row('00005')],
        undefined,
        undefined,
        technicians,
      );
      await service.sync();
      return (await repo.findByNumber('00005'))?.technicianId;
    };
    expect(await assigned([edgar])).toBe('edgar');
    expect(await assigned([edgar, { id: 'two', name: 'Dos' }])).toBeNull();
  });

  it('joins each new order with its registered client; without a clear one it keeps only the name', async () => {
    const { service, repo } = setup([
      HEADER,
      row('D001', undefined, { 4: 'Dra. Registrada' }),
      row('T001', undefined, { 4: 'Dra. Registrada' }),
      row('D002', undefined, { 4: 'Otra Persona' }),
    ]);
    await service.sync();
    const of = async (number: string) => {
      const o = await repo.findByNumber(number);
      return [o?.client, o?.clientId];
    };
    expect(await of('D001')).toEqual(['Dra. Registrada', 'c1']);
    expect(await of('T001')).toEqual(['Dra. Registrada', null]);
    expect(await of('D002')).toEqual(['Otra Persona', null]);
  });

  it('creates the new orders, as laboratory, whatever their payment status', async () => {
    const { service, repo } = setup([
      HEADER,
      row('00005'),
      row('00006', undefined, { 3: 'Pagada' }),
      row('00007', undefined, { 3: 'Pago parcial' }),
    ]);
    const summary = await service.sync();
    expect(summary).toMatchObject({
      created: 3,
      updated: 0,
      unchanged: 0,
      skipped: [],
    });
    const stored = await repo.findByNumber('00006');
    expect(stored).toMatchObject({
      area: 'LAB',
      paymentStatus: 'PAID',
      client: 'Dra. Demo',
    });
    expect(stored?.procedures).toEqual([
      expect.objectContaining({
        workType: 'Carilla Resina Fresada',
        pieces: 2,
        authorization: 'AUTHORIZED',
      }),
    ]);
  });

  it('is idempotent: running again creates nothing and duplicates nothing', async () => {
    const { service, repo } = setup([HEADER, row('00005'), row('00006')]);
    await service.sync();
    const again = await service.sync();
    expect(again).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    expect((await repo.list({ limit: 50, offset: 0 })).total).toBe(2);
  });

  it("resending an order updates only the payment status: Camila's area and decisions stay", async () => {
    const repo = new InMemoryOrders();
    const { service, reader } = setup(
      [HEADER, row('00005')],
      '2026-11-01',
      repo,
    );
    await service.sync();
    const stored = (await repo.findByNumber('00005'))!;
    stored.area = 'CLINIC'; // Camila lo cambió
    stored.procedures[0].authorization = 'REJECTED'; // y rechazó el procedimiento
    reader.table = [
      HEADER,
      row('00005', undefined, {
        2: '⚡ PRIME',
        3: 'Pagada',
        5: '9 x Otra cosa — $ 1',
      }),
    ];
    expect(await service.sync()).toMatchObject({ created: 0, updated: 1 });
    expect(await repo.findByNumber('00005')).toMatchObject({
      paymentStatus: 'PAID',
      area: 'CLINIC',
      priority: 'NORMAL',
      procedures: [
        expect.objectContaining({ pieces: 2, authorization: 'REJECTED' }),
      ],
    });
  });

  it('ignores the orders before the cut-off date and says how many', async () => {
    const { service, repo } = setup(
      [
        HEADER,
        row('00001', '31/10/2026 23:59'),
        row('00002', '01/11/2026 00:00'),
      ],
      '2026-11-01',
    );
    expect(await service.sync()).toMatchObject({ created: 1, beforeCutoff: 1 });
    expect(await repo.findByNumber('00001')).toBeNull();
  });

  it('skips what it cannot read with the reason, and still creates the rest', async () => {
    const { service } = setup([
      HEADER,
      row('00005'),
      row('', undefined),
      row('00008', undefined, { 5: 'sin formato' }),
      row('JG'),
    ]);
    const summary = await service.sync();
    expect(summary.created).toBe(1);
    expect(summary.skipped).toEqual([
      { number: null, reason: 'ORDER_NUMBER_MISSING' },
      { number: '00008', reason: 'DETAIL_UNREADABLE' },
      { number: 'JG', reason: 'ORDER_NUMBER_INVALID' },
    ]);
  });

  it('a failure saving one order does not stop the others and a rerun completes it without duplicating', async () => {
    class Flaky extends InMemoryOrders {
      failOnce = true;
      override create(order: NewOrder) {
        if (order.number === '00006' && this.failOnce) {
          this.failOnce = false;
          return Promise.reject(new Error('base caída'));
        }
        return super.create(order);
      }
    }
    const repo = new Flaky();
    const { service } = setup(
      [HEADER, row('00005'), row('00006'), row('00007')],
      '2026-11-01',
      repo,
    );
    const first = await service.sync();
    expect(first).toMatchObject({
      created: 2,
      skipped: [{ number: '00006', reason: 'SAVE_FAILED' }],
    });
    const second = await service.sync();
    expect(second).toMatchObject({ created: 1, unchanged: 2, skipped: [] });
    expect((await repo.list({ limit: 50, offset: 0 })).total).toBe(3);
  });

  it('when another run created the order meanwhile it counts as existing, not as a duplicate', async () => {
    class Racy extends InMemoryOrders {
      override async findByNumber(number: string) {
        return this.raced ? super.findByNumber(number) : null; // la primera lectura no la ve
      }
      raced = false;
      override async create(order: NewOrder): Promise<OrderRecord> {
        const created = await super.create(order);
        this.raced = true;
        throw Object.assign(new Conflict('dup', 'ORDER_NUMBER_TAKEN'), {
          created,
        });
      }
    }
    const { service, repo } = setup(
      [HEADER, row('00005')],
      '2026-11-01',
      new Racy(),
    );
    expect(await service.sync()).toMatchObject({
      created: 0,
      unchanged: 1,
      skipped: [],
    });
    expect((await repo.list({ limit: 50, offset: 0 })).total).toBe(1);
  });

  it('refuses to run without a cut-off date or when the sheet lacks a required column', async () => {
    await expect(setup([HEADER], null).service.sync()).rejects.toMatchObject({
      code: 'SYNC_NOT_CONFIGURED',
    });
    const noDate = setup([['N° orden', 'Prioridad']]);
    await expect(noDate.service.sync()).rejects.toBeInstanceOf(
      BusinessRuleViolation,
    );
    await expect(noDate.service.sync()).rejects.toMatchObject({
      code: 'SHEET_HEADERS_MISSING',
    });
  });

  it('lets a Google outage through as is: nothing was written and a retry is safe', async () => {
    const { service, repo } = setup(
      new UpstreamUnavailable('Google no responde'),
    );
    await expect(service.sync()).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect((await repo.list({ limit: 50, offset: 0 })).total).toBe(0);
  });
});
