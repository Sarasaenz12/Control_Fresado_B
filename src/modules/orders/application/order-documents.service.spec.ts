import { InMemoryFileStorage } from '../../../common/storage/testing/in-memory-file-storage.js';
import { NotFound } from '../../../common/errors/domain-error.js';
import type { OrderRecord } from '../domain/order.js';
import { OrderDocumentsService } from './order-documents.service.js';
import {
  InMemoryOrderDocuments,
  InMemoryPdfText,
} from './testing/in-memory-order-documents.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

const NOW = new Date('2026-12-11T15:00:00Z');
const pdf = (extra = '') => Buffer.from(`%PDF-1.7\n${extra}\n%%EOF\n`);
type Kind = 'WORK_ORDER' | 'PRICE_TICKET';
/** Texto que traería un PDF real de esa clase y esa orden. */
const body = (number: string, kind: Kind) =>
  kind === 'WORK_ORDER'
    ? `ORDEN DE TRABAJO N° ${number}\nTRABAJOS\nCorona — T1\nCantidad: 1 [ ] Listo\n- - - - - -`
    : `FACTURA N° ${number}\nDETALLE\nCorona — T1\n1 x $ 10 = $ 10\nApoyos\n1 x A COTIZAR\n- - - - - -`;
const unreadable = pdf('SIN TEXTO');
const order = (number: string): OrderRecord => ({
  id: `id-${number}`,
  number,
  client: 'Cliente',
  clientId: null,
  technicianId: null,
  area: 'LAB',
  priority: 'NORMAL',
  paymentStatus: null,
  receivedAt: NOW,
  missingInfo: null,
  cancellation: null,
  procedures: [],
});

const setup = (...orders: OrderRecord[]) => {
  const docs = new InMemoryOrderDocuments();
  const storage = new InMemoryFileStorage();
  let n = 0;
  const service = new OrderDocumentsService(
    docs,
    new InMemoryOrders(orders),
    storage,
    new InMemoryPdfText(),
    1024,
    () => NOW,
    () => `0000000${(n += 1)}-0000-0000-0000-000000000000`,
  );
  return { service, docs, storage };
};
const upload = (
  service: OrderDocumentsService,
  name: string,
  kind: Kind = 'WORK_ORDER',
  bytes?: Buffer,
) =>
  service.upload(
    {
      name,
      // Por defecto el PDF trae dentro el mismo número que el nombre (o 00026 si el nombre no trae).
      bytes: bytes ?? pdf(body(/\d{5}/.exec(name)?.[0] ?? '00026', kind)),
    },
    kind,
    'camila',
  );

describe('OrderDocumentsService.upload', () => {
  it('links the PDF to the order whose number (with zeros) is in the file name', async () => {
    const { service, storage } = setup(order('00026'));
    const view = await upload(service, 'Orden 00026.pdf');
    expect(view).toMatchObject({
      kind: 'WORK_ORDER',
      status: 'LINKED',
      orderId: 'id-00026',
      detectedNumber: '00026',
      reviewReason: null,
    });
    expect(storage.files.size).toBe(1);
  });

  it('an order can have its work order and its price ticket, one of each', async () => {
    const { service } = setup(order('00026'));
    await upload(service, '00026.pdf', 'WORK_ORDER');
    await upload(service, 'ticket 00026.pdf', 'PRICE_TICKET');
    expect(
      (await service.forOrder('id-00026'))
        .map((d) => d.kind)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(['PRICE_TICKET', 'WORK_ORDER']);
  });

  it.each([
    ['00026 y 00027.pdf', 'NUMBER_AMBIGUOUS'],
    ['00099.pdf', 'ORDER_NOT_FOUND'],
  ])(
    '%s waits for review (%s) instead of being guessed',
    async (name, reason) => {
      const { service } = setup(order('00026'), order('00027'));
      const view = await upload(service, name);
      expect(view).toMatchObject({
        status: 'PENDING_REVIEW',
        orderId: null,
        reviewReason: reason,
      });
      expect((await service.pending()).map((d) => d.id)).toEqual([view.id]);
    },
  );

  it('an incomplete PDF waits for review even if the number is clear', async () => {
    const { service } = setup(order('00026'));
    const view = await upload(
      service,
      '00026.pdf',
      'WORK_ORDER',
      Buffer.from('%PDF-1.7\ncortado'),
    );
    expect(view).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewReason: 'PDF_INCOMPLETE',
      detectedNumber: '00026',
    });
  });

  it('a second PDF of the same kind for the same order is kept for review, never overwrites', async () => {
    const { service, docs } = setup(order('00026'));
    const first = await upload(service, '00026.pdf');
    const second = await upload(service, '00026 (1).pdf');
    expect(second).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewReason: 'ALREADY_LINKED',
    });
    expect(docs.rows.find((r) => r.id === first.id)?.orderId).toBe('id-00026');
  });

  it('refuses an empty file, one that is too large and one that is not a PDF', async () => {
    const { service, docs, storage } = setup(order('00026'));
    await expect(
      upload(service, '00026.pdf', 'WORK_ORDER', Buffer.alloc(0)),
    ).rejects.toMatchObject({ code: 'DOCUMENT_EMPTY' });
    await expect(
      upload(service, '00026.pdf', 'WORK_ORDER', pdf('x'.repeat(2000))),
    ).rejects.toMatchObject({ code: 'DOCUMENT_TOO_LARGE' });
    await expect(
      upload(service, '00026.pdf', 'WORK_ORDER', Buffer.from('MZ ejecutable')),
    ).rejects.toMatchObject({ code: 'DOCUMENT_NOT_PDF' });
    expect(docs.rows).toHaveLength(0);
    expect(storage.files.size).toBe(0);
  });

  it('cleans up the stored file when saving the record fails', async () => {
    const { service, docs, storage } = setup(order('00026'));
    docs.create = () => Promise.reject(new Error('base caída'));
    await expect(upload(service, '00026.pdf')).rejects.toThrow('base caída');
    expect(storage.files.size).toBe(0);
  });

  it('shows only a safe display name', async () => {
    const { service } = setup(order('00026'));
    expect((await upload(service, '..\\..\\secreto\\00026.pdf')).name).toBe(
      '00026.pdf',
    );
  });
});

describe('OrderDocumentsService.upload — contenido del PDF', () => {
  it('exposes what it read, and only the ticket item that says A COTIZAR is marked', async () => {
    const { service } = setup(order('00026'));
    const view = await upload(service, 'ticket 00026.pdf', 'PRICE_TICKET');
    expect(view.reading?.items.map((i) => [i.name, i.toQuote])).toEqual([
      ['Corona', false],
      ['Apoyos', true],
    ]);
  });

  it('uses the number inside the PDF when the file name has none', async () => {
    const { service } = setup(order('00026'));
    const view = await upload(service, 'escaneo.pdf');
    expect(view).toMatchObject({
      status: 'LINKED',
      orderId: 'id-00026',
      detectedNumber: '00026',
    });
  });

  it('a PDF with no readable text waits for review with no reading, even if the name has a number', async () => {
    const { service } = setup(order('00026'));
    const view = await upload(service, '00026.pdf', 'WORK_ORDER', unreadable);
    expect(view).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewReason: 'CONTENT_UNREADABLE',
      detectedNumber: '00026',
      reading: null,
    });
  });

  it('waits for review when the number inside differs from the file name', async () => {
    const { service } = setup(order('00026'), order('00027'));
    const view = await upload(
      service,
      '00026.pdf',
      'WORK_ORDER',
      pdf(body('00027', 'WORK_ORDER')),
    );
    expect(view).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewReason: 'NUMBER_MISMATCH',
      detectedNumber: '00026',
    });
    expect(view.reading?.number).toBe('00027');
  });

  it('waits for review when a work order is uploaded as a price ticket', async () => {
    const { service } = setup(order('00026'));
    const view = await upload(
      service,
      '00026.pdf',
      'PRICE_TICKET',
      pdf(body('00026', 'WORK_ORDER')),
    );
    expect(view).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewReason: 'KIND_MISMATCH',
    });
  });

  it('reading never touches the order: its procedures and authorization stay as they were', async () => {
    const o = order('00026');
    const { service } = setup(o);
    await upload(service, 'ticket 00026.pdf', 'PRICE_TICKET');
    expect(o.procedures).toEqual([]);
  });
});

describe('OrderDocumentsService.assign', () => {
  it('Camila links a pending PDF to the right order and it leaves the queue', async () => {
    const { service } = setup(order('00026'));
    const pending = await upload(
      service,
      'escaneo.pdf',
      'WORK_ORDER',
      unreadable,
    );
    const view = await service.assign(pending.id, '26');
    expect(view).toMatchObject({
      status: 'LINKED',
      orderId: 'id-00026',
      reviewReason: null,
    });
    expect(await service.pending()).toEqual([]);
  });

  it('links to a lettered order however Camila writes its number', async () => {
    const { service } = setup(order('D001'));
    const pending = await upload(
      service,
      'escaneo.pdf',
      'WORK_ORDER',
      unreadable,
    );
    expect(await service.assign(pending.id, 'd-1')).toMatchObject({
      status: 'LINKED',
      orderId: 'id-D001',
    });
  });

  it('refuses an unknown document, an invalid or unknown number, a linked document and a taken slot', async () => {
    const { service } = setup(order('00026'), order('00027'));
    const pending = await upload(
      service,
      'escaneo.pdf',
      'WORK_ORDER',
      unreadable,
    );
    await expect(service.assign('nope', '26')).rejects.toBeInstanceOf(NotFound);
    await expect(service.assign(pending.id, 'JG')).rejects.toMatchObject({
      code: 'ORDER_NUMBER_INVALID',
    });
    await expect(service.assign(pending.id, '99')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
    await upload(service, '00026.pdf');
    await expect(service.assign(pending.id, '26')).rejects.toMatchObject({
      code: 'DOCUMENT_ALREADY_LINKED',
    });
    await service.assign(pending.id, '27');
    await expect(service.assign(pending.id, '27')).rejects.toMatchObject({
      code: 'DOCUMENT_NOT_PENDING',
    });
  });
});

describe('OrderDocumentsService.download', () => {
  it('returns the stored bytes with the display name, and 404 when the file is gone', async () => {
    const { service, storage } = setup(order('00026'));
    const view = await upload(service, '00026.pdf');
    expect(
      (await service.download(view.id)).bytes.subarray(0, 4).toString(),
    ).toBe('%PDF');
    storage.files.clear();
    await expect(service.download(view.id)).rejects.toMatchObject({
      code: 'DOCUMENT_FILE_MISSING',
    });
    await expect(service.download('nope')).rejects.toMatchObject({
      code: 'DOCUMENT_NOT_FOUND',
    });
  });
});
