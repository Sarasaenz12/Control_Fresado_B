import { keysOf, startE2eApp } from './helpers/e2e-app.js';
import { textPdf } from './helpers/text-pdf.js';

const DOCS = '/api/order-documents';
const SEP = '- - - - - - - - -';
/** PDF real (con texto) de una orden de trabajo o de un ticket de precios. `filler` agranda el archivo. */
const workOrder = (number: string, filler = '') =>
  textPdf([
    `ORDEN DE TRABAJO N ${number}`,
    'TRABAJOS',
    'Corona - T1',
    'Cantidad: 1 [ ] Listo',
    SEP,
    filler,
  ]);
const ticket = (number: string) =>
  textPdf([
    `FACTURA N ${number}`,
    'DETALLE',
    'Corona - T1',
    '1 x $ 10.000 = $ 10.000',
    'Apoyos adicionales - T2',
    '1 x A COTIZAR',
    SEP,
  ]);

describe('Order documents (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();
  const upload = (name: string, bytes: Buffer, kind = 'WORK_ORDER') =>
    e2e
      .asAdmin(api().post(DOCS))
      .field('kind', kind)
      .attach('file', bytes, name);

  beforeAll(async () => {
    e2e = await startE2eApp();
    for (const number of ['00026', '00027']) {
      await e2e.prisma.order.create({
        data: {
          number,
          client: 'Cliente Doc',
          area: 'LAB',
          procedures: { create: [{ workType: 'Corona', pieces: 1 }] },
        },
      });
    }
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await api().get(`${DOCS}/pending`).expect(401);
    await e2e.asTech(api().get(`${DOCS}/pending`)).expect(403);
    await e2e.asTech(api().post(DOCS)).expect(403);
  });

  it('links the PDF to the order and returns what it read; it can be downloaded back', async () => {
    const res = await upload('Orden 00026.pdf', workOrder('00026')).expect(201);
    expect(res.body).toMatchObject({
      kind: 'WORK_ORDER',
      status: 'LINKED',
      detectedNumber: '00026',
      reviewReason: null,
    });
    expect(res.body.reading).toEqual({
      documentType: 'WORK_ORDER',
      number: '00026',
      items: [
        { name: 'Corona - T1', detail: null, quantity: 1, toQuote: false },
      ],
    });
    expect(keysOf(res.body)).toEqual([
      'detectedNumber',
      'id',
      'kind',
      'name',
      'orderId',
      'reading',
      'reviewReason',
      'size',
      'status',
      'uploadedAt',
    ]);
    const order = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: '00026' },
    });
    expect(res.body.orderId).toBe(order.id);

    const list = await e2e
      .asAdmin(api().get(`/api/orders/${order.id}/documents`))
      .expect(200);
    expect(list.body).toHaveLength(1);
    const file = await e2e
      .asAdmin(api().get(`${DOCS}/${res.body.id}/file`))
      .buffer(true)
      .expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(file.body).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('marks A COTIZAR from the price ticket without touching the order', async () => {
    const res = await upload(
      'ticket 00026.pdf',
      ticket('00026'),
      'PRICE_TICKET',
    ).expect(201);
    expect(res.body.status).toBe('LINKED');
    expect(
      res.body.reading.items.map((i: { name: string; toQuote: boolean }) => [
        i.name,
        i.toQuote,
      ]),
    ).toEqual([
      ['Corona - T1', false],
      ['Apoyos adicionales - T2', true],
    ]);
    const order = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: '00026' },
      include: { procedures: true },
    });
    expect(order.procedures.map((p) => p.authorization)).toEqual([
      'AUTHORIZED',
    ]); // el ticket no cambia nada
    expect(
      (
        await e2e
          .asAdmin(api().get(`/api/orders/${order.id}/documents`))
          .expect(200)
      ).body,
    ).toHaveLength(2);
  });

  it('keeps for review what it cannot decide, with the reason, and Camila resolves it', async () => {
    const unreadable = (
      await upload(
        '00026 (escaneo).pdf',
        textPdf(['solo una foto escaneada']),
      ).expect(201)
    ).body;
    const missing = (await upload('00099.pdf', workOrder('00099')).expect(201))
      .body;
    const duplicate = (
      await upload('00026 (copia).pdf', workOrder('00026')).expect(201)
    ).body;
    const cut = (
      await upload('00027.pdf', Buffer.from('%PDF-1.7\ncortado')).expect(201)
    ).body;
    const mismatch = (
      await upload('00027 (otro).pdf', workOrder('00026')).expect(201)
    ).body;
    const wrongKind = (
      await upload('00027 (ticket).pdf', ticket('00027')).expect(201)
    ).body;
    expect(
      [unreadable, missing, duplicate, cut, mismatch, wrongKind].map(
        (d) => d.reviewReason,
      ),
    ).toEqual([
      'CONTENT_UNREADABLE',
      'ORDER_NOT_FOUND',
      'ALREADY_LINKED',
      'PDF_INCOMPLETE',
      'NUMBER_MISMATCH',
      'KIND_MISMATCH',
    ]);
    expect(unreadable.reading).toBeNull();
    expect(
      (await e2e.asAdmin(api().get(`${DOCS}/pending`)).expect(200)).body,
    ).toHaveLength(6);

    const fixed = await e2e
      .asAdmin(api().put(`${DOCS}/${unreadable.id}/order`))
      .send({ number: '27' })
      .expect(200);
    expect(fixed.body).toMatchObject({ status: 'LINKED', reviewReason: null });
    expect(
      (await e2e.asAdmin(api().get(`${DOCS}/pending`)).expect(200)).body,
    ).toHaveLength(5);
    expect(
      (
        await e2e
          .asAdmin(api().put(`${DOCS}/${cut.id}/order`))
          .send({ number: '27' })
          .expect(409)
      ).body.code,
    ).toBe('DOCUMENT_ALREADY_LINKED');
    expect(
      (
        await e2e
          .asAdmin(api().put(`${DOCS}/${unreadable.id}/order`))
          .send({ number: '27' })
          .expect(409)
      ).body.code,
    ).toBe('DOCUMENT_NOT_PENDING');
    await e2e
      .asAdmin(api().put(`${DOCS}/${cut.id}/order`))
      .send({ number: '99' })
      .expect(404);
  });

  it('refuses a missing file, a bad kind, a non-PDF, an empty file and an oversized one', async () => {
    await e2e.asAdmin(api().post(DOCS)).field('kind', 'WORK_ORDER').expect(422);
    expect(
      (
        await e2e
          .asAdmin(api().post(DOCS))
          .field('kind', 'OTRO')
          .attach('file', workOrder('00026'), '00026.pdf')
          .expect(422)
      ).body.code,
    ).toBe('DOCUMENT_KIND_INVALID');
    expect(
      (await upload('00026.pdf', Buffer.from('MZ ejecutable')).expect(422)).body
        .code,
    ).toBe('DOCUMENT_NOT_PDF');
    expect(
      (await upload('00026.pdf', Buffer.alloc(0)).expect(422)).body.code,
    ).toBe('DOCUMENT_EMPTY');
    expect(
      (
        await upload('00026.pdf', workOrder('00026', 'x'.repeat(4000))).expect(
          422,
        )
      ).body.code,
    ).toBe('DOCUMENT_TOO_LARGE'); // límite de las pruebas: 2 KB
  });

  it('concurrency: two simultaneous PDFs of the same kind for one order — one links, the other waits for review', async () => {
    await e2e.prisma.order.create({
      data: {
        number: '00030',
        client: 'Cliente Carrera',
        area: 'LAB',
        procedures: { create: [{ workType: 'Corona', pieces: 1 }] },
      },
    });
    const bodies = (
      await Promise.all([
        upload('00030.pdf', workOrder('00030')),
        upload('00030 (2).pdf', workOrder('00030')),
      ])
    ).map((r) => r.body);
    expect(
      bodies
        .map((b) => b.status)
        .sort((a: string, b: string) => a.localeCompare(b)),
    ).toEqual(['LINKED', 'PENDING_REVIEW']);
    const order = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: '00030' },
    });
    expect(
      await e2e.prisma.orderDocument.count({ where: { orderId: order.id } }),
    ).toBe(1);
  });
});
