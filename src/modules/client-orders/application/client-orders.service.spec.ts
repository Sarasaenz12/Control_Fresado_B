import { RecordingMailer } from '../../../common/mail/testing/recording-mailer.js';
import type { OrderIntake, OrderView } from '../../orders/index.js';
import type { ProductView } from '../../products/index.js';
import {
  ClientOrdersService,
  type SendOrderInput,
} from './client-orders.service.js';

const product = (
  id: string,
  questions: ProductView['questions'],
  price: number | null,
) =>
  ({
    id,
    questions,
    versions: {
      DOCTOR: { name: id, price, active: true },
      DENTAL_TECHNICIAN: null,
      PUBLIC: null,
    },
  }) as unknown as ProductView;

const item = (productId: string, price: number | null) => ({
  productId,
  teeth: [11],
  quantity: 1,
  color: null,
  answers: null,
  price,
});
const input = (over: Partial<SendOrderInput> = {}): SendOrderInput => ({
  requestKey: 'k1',
  items: [item('corona', 255_000)],
  priority: 'NORMAL',
  observations: null,
  pendingCase: null,
  scanUse: null,
  paymentMethod: 'CASH',
  patient: { name: 'Paciente Demo', identification: null },
  ...over,
});

const setup = (isNew = true) => {
  const mailer = new RecordingMailer();
  const onMailError = vi.fn();
  const place = vi.fn<OrderIntake['place']>(() =>
    Promise.resolve({
      isNew,
      order: {
        id: 'o1',
        number: 'D001',
        dueDate: '2026-12-31',
        pricing: { total: 255_000, toQuote: 0 },
        procedures: [],
        technicianId: 'edgar',
      } as unknown as OrderView,
    }),
  );
  const addFile = vi.fn<OrderIntake['addFile']>(() =>
    Promise.resolve({ id: 'f1', name: 'a.stl', key: 'interno' }),
  );
  const service = new ClientOrdersService(
    {
      buyer: () =>
        Promise.resolve({
          clientId: 'c1',
          email: 'doctora@prueba.test',
          name: 'Dra. Prueba',
          type: 'DOCTOR',
        }),
    },
    {
      list: () =>
        Promise.resolve([
          product('corona', 'CROWN', 255_000),
          product('paciente', 'PATIENT_SCAN', 90_000),
        ]),
    },
    { place, addFile },
    {
      findById: (id) =>
        Promise.resolve(
          (id === 'o1'
            ? { clientId: 'c1' }
            : id === 'ajena'
              ? { clientId: 'c2' }
              : null) as never,
        ),
    },
    {
      get: () =>
        Promise.resolve({
          name: 'VANTIA',
          phone: '300',
          email: null,
          address: null,
          footerNote: 'Interna',
          transferKey: '@demo',
          hasLogo: true,
          hasTransferQr: false,
        }),
      image: vi.fn(),
    },
    mailer,
    'http://api/qr',
    onMailError,
  );
  return { service, place, addFile, mailer, onMailError };
};

describe('ClientOrdersService', () => {
  it('places the order of whoever has the session and tells only what the client needs', async () => {
    const { service, place } = setup();
    expect(await service.send('account', input())).toEqual({
      id: 'o1',
      number: 'D001',
      dueDate: '2026-12-31',
      total: 255_000,
      mayChange: false,
      nextSteps: [],
    });
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'account',
        client: { id: 'c1', name: 'Dra. Prueba', type: 'DOCTOR' },
        request: {
          observations: null,
          paymentMethod: 'CASH',
          patient: { name: 'Paciente Demo', identification: null },
        },
      }),
    );
  });

  it('tells what is still missing in the answer, the mail and the observations', async () => {
    const { service, place, mailer } = setup();
    const { nextSteps } = await service.send(
      'account',
      input({ pendingCase: 'MODEL' }),
    );
    expect(nextSteps).toEqual(['Lleva o envía el modelo físico a VANTIA.']);
    expect(mailer.sent[0].text).toContain(nextSteps[0]);
    expect(place.mock.calls[0][0].request.observations).toBe(
      'Caso: envía el modelo físico.',
    );
  });

  it('does not place it when a price is not the one the client saw', async () => {
    const { service, place } = setup();
    await expect(
      service.send('account', input({ items: [item('corona', 200_000)] })),
    ).rejects.toMatchObject({ code: 'PRICES_CHANGED', status: 409 });
    await expect(
      service.send('account', input({ items: [item('otro', 1)] })),
    ).rejects.toMatchObject({ code: 'PRODUCT_NOT_OFFERED' });
    expect(place).not.toHaveBeenCalled();
  });

  it('scanning a patient needs their identification', async () => {
    const { service } = setup();
    const items = [item('paciente', 90_000)];
    await expect(
      service.send('account', input({ items })),
    ).rejects.toMatchObject({ code: 'PATIENT_IDENTIFICATION_REQUIRED' });
    const patient = { name: 'Paciente Demo', identification: '1' };
    await service.send('account', input({ items, patient }));
  });

  it('mails the summary once, without the patient; a failed mail does not lose the order', async () => {
    const { service, mailer } = setup();
    await service.send('account', input());
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({ to: 'doctora@prueba.test' });
    expect(JSON.stringify(mailer.sent)).not.toContain('Paciente');

    const repeated = setup(false);
    await repeated.service.send('account', input());
    expect(repeated.mailer.sent).toHaveLength(0);

    const failing = setup();
    failing.mailer.send = () => Promise.reject(new Error('sin red'));
    expect((await failing.service.send('account', input())).number).toBe(
      'D001',
    );
    expect(failing.onMailError).toHaveBeenCalled();
  });

  it('tells the client only how to reach and pay VANTIA', async () => {
    expect(await setup().service.contact()).toEqual({
      phone: '300',
      email: null,
      address: null,
      transferKey: '@demo',
      hasTransferQr: false,
    });
  });

  it('takes files only for the client’s own orders', async () => {
    const { service, addFile } = setup();
    const file = { name: 'a.stl', bytes: Buffer.from('x') };
    expect(await service.addFile('account', 'o1', file)).toEqual({
      id: 'f1',
      name: 'a.stl',
    });
    for (const other of ['ajena', 'nada']) {
      await expect(
        service.addFile('account', other, file),
      ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    }
    expect(addFile).toHaveBeenCalledTimes(1);
  });
});
