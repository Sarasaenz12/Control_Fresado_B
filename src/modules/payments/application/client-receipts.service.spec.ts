import { InMemoryFileStorage } from '../../../common/storage/testing/in-memory-file-storage.js';
import type { OrderRecord } from '../../orders/index.js';
import { ClientReceiptsService } from './client-receipts.service.js';
import type {
  ClientReceiptRecord,
  ReceiptRepository,
} from './receipt-repository.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const file = { name: 'pago.png', bytes: PNG };
const NOW = new Date('2026-12-29T15:00:00.000Z');

const setup = (order: Partial<OrderRecord> | null = {}) => {
  const saved: ClientReceiptRecord[] = [];
  const storage = new InMemoryFileStorage();
  const receipts = {
    listByOrder: () => Promise.resolve(saved),
    listWaiting: () => Promise.resolve(saved),
    add: vi.fn(({ orderId, file: meta, at }) => {
      const record: ClientReceiptRecord = {
        ...meta,
        id: `r${saved.length + 1}`,
        orderId,
        sentAt: at,
        state: 'WAITING',
        rejection: null,
      };
      saved.push(record);
      return Promise.resolve(record);
    }),
    reject: vi.fn(({ receipt, reason, at }) =>
      Promise.resolve({
        ...receipt,
        state: 'REJECTED' as const,
        rejection: { at, by: 'Leidy', reason },
      }),
    ),
    ordersToReview: () => Promise.resolve([]),
  } satisfies ReceiptRepository;
  const record =
    order &&
    ({
      id: 'o1',
      priority: 'NORMAL',
      paymentStatus: null,
      cancellation: null,
      procedures: [
        {
          id: 'w1',
          pieces: 1,
          teeth: null,
          authorization: 'AUTHORIZED',
          charge: {
            unitPrice: 100_000,
            toQuote: false,
            units: null,
            quoted: false,
          },
        },
      ],
      ...order,
    } as OrderRecord);
  const service = new ClientReceiptsService(
    receipts,
    { findById: () => Promise.resolve(record) },
    storage,
    1000,
    () => NOW,
  );
  return { service, receipts, saved };
};

describe('ClientReceiptsService', () => {
  it('keeps the receipt waiting, with its file', async () => {
    const { service } = setup();
    expect(await service.send('o1', file)).toEqual({
      id: 'r1',
      name: 'pago.png',
      mimeType: 'image/png',
      sentAt: NOW.toISOString(),
      state: 'WAITING',
      rejection: null,
    });
    expect((await service.download('o1', 'r1')).bytes).toEqual(PNG);
  });

  it.each([
    ['a missing order', null, 'ORDER_NOT_FOUND'],
    [
      'a cancelled order',
      { cancellation: { at: NOW, reason: 'No va', byId: 'camila' } },
      'ORDER_CANCELLED',
    ],
    ['a paid order', { paid: 100_000 }, 'ORDER_ALREADY_PAID'],
  ])('refuses %s', async (_, order, code) => {
    const { service, receipts } = setup(order);
    await expect(service.send('o1', file)).rejects.toMatchObject({ code });
    expect(receipts.add).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a photo or a PDF', async () => {
    const { service, saved } = setup();
    await expect(
      service.send('o1', { name: 'pago.png', bytes: Buffer.from('texto') }),
    ).rejects.toThrow();
    expect(saved).toEqual([]);
  });

  it('rejects with the reason the client reads', async () => {
    const { service } = setup();
    await service.send('o1', file);
    const reject = (id: string, reason: string) =>
      service.reject('o1', id, reason, 'leidy');
    await expect(reject('r1', ' ')).rejects.toMatchObject({
      code: 'RECEIPT_REASON_INVALID',
    });
    await expect(reject('otro', 'No se lee')).rejects.toMatchObject({
      code: 'RECEIPT_NOT_FOUND',
    });
    expect(await reject('r1', 'No se lee')).toMatchObject({
      state: 'REJECTED',
      rejection: { by: 'Leidy', reason: 'No se lee' },
    });
  });

  it('the file of a recorded one belongs to its payment', async () => {
    const { service, saved } = setup();
    await service.send('o1', file);
    saved[0].key = null;
    await expect(service.download('o1', 'r1')).rejects.toMatchObject({
      code: 'RECEIPT_NOT_FOUND',
    });
  });
});
