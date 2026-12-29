import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import { Mailer } from '../src/common/mail/mailer.js';
import { RecordingMailer } from '../src/common/mail/testing/recording-mailer.js';
import { keysOf, PASSWORD, startE2eApp } from './helpers/e2e-app.js';

/** Imagen PNG de un punto. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const SCAN = Buffer.from('solid demo');
const key = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const account = (email: string, over = {}) => ({
  email,
  password: PASSWORD,
  name: 'Dra. Prueba',
  type: 'DOCTOR',
  rethus: '1234567',
  phone: '300 000 0000',
  address: 'Calle 1 # 2-3',
  acceptsDataPolicy: true,
  ...over,
});

describe('Client orders (e2e)', () => {
  const mailer = new RecordingMailer();
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let doctor: string;
  let other: string;
  let productId: string;
  let orderId: string;
  const api = () => e2e.api();
  const as = (token: string, req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);
  const register = async (body: object) =>
    (await api().post('/api/portal/auth/register').send(body).expect(201)).body
      .accessToken as string;
  const verify = (email: string) =>
    e2e.prisma.clientAccount.update({
      where: { email },
      data: { emailVerifiedAt: new Date() },
    });
  const order = (over: object = {}, item: object = {}) => ({
    requestKey: key(1),
    items: [
      {
        productId,
        teeth: [11, 21],
        color: 'VITA A2',
        answers: { mounting: 'BOTH', implantTeeth: [11] },
        price: 255_000,
        ...item,
      },
    ],
    priority: 'PRIME',
    observations: 'Ajustar oclusión',
    pendingCase: 'MODEL',
    paymentMethod: 'TRANSFER',
    patient: { name: 'Paciente Demo', identification: null },
    patientConsent: true,
    accepted: true,
    ...over,
  });
  const send = (token: string, body: object) =>
    as(token, api().post('/api/portal/orders')).send(body);

  beforeAll(async () => {
    e2e = await startE2eApp([], (b) =>
      b.overrideProvider(Mailer).useValue(mailer),
    );
    const text = {
      summary: '',
      description: '',
      note: null,
      facts: [],
      active: true,
    };
    const created = await e2e
      .asAdmin(api().post('/api/products'))
      .send({
        category: 'CROWN',
        questions: 'CROWN',
        material: 'Zirconia',
        aestheticLevel: null,
        versions: {
          DOCTOR: { ...text, name: 'Corona Demo', price: 255_000 },
          DENTAL_TECHNICIAN: { ...text, name: 'Corona Técnico', price: 90_000 },
        },
      })
      .expect(201);
    productId = created.body.id;
    doctor = await register(account('doctora@prueba.test'));
    other = await register(
      account('tecnico@prueba.test', {
        name: 'Técnico Prueba',
        type: 'DENTAL_TECHNICIAN',
        rethus: null,
      }),
    );
  });
  afterAll(() => e2e.close());

  it('needs a client session and a confirmed email', async () => {
    await api().post('/api/portal/orders').send(order()).expect(401);
    await send(e2e.adminToken, order()).expect(401);
    const refused = await send(doctor, order()).expect(422);
    expect(refused.body.code).toBe('EMAIL_NOT_CONFIRMED');
    await verify('doctora@prueba.test');
    await verify('tecnico@prueba.test');
  });

  it('needs the patient, the consent and the acceptance', async () => {
    await send(doctor, order({ patientConsent: false })).expect(400);
    await send(doctor, order({ accepted: false })).expect(400);
    const nameless = { name: ' ', identification: null };
    await send(doctor, order({ patient: nameless })).expect(400);
    await send(doctor, order({}, { teeth: [99] })).expect(400);
    await send(doctor, order({ items: [] })).expect(400);
  });

  it('refuses an old price, so the client sees the new one first', async () => {
    const res = await send(doctor, order({}, { price: 200_000 })).expect(409);
    expect(res.body.code).toBe('PRICES_CHANGED');
  });

  it('shows where to transfer, with a QR anyone can open from the mail', async () => {
    await as(doctor, api().put('/api/lab-profile'))
      .send({ name: 'X' })
      .expect(401);
    await e2e
      .asAdmin(api().put('/api/lab-profile'))
      .send({ name: 'VANTIA', transferKey: ' @llave-demo ' })
      .expect(200);
    await api().get('/api/portal/transfer-qr').expect(404);
    await e2e
      .asAdmin(api().put('/api/lab-profile/transfer-qr'))
      .attach('file', PIXEL, 'qr.png')
      .expect(200);
    await api().get('/api/portal/transfer-qr').expect(200);
    await api().get('/api/portal/me/contact').expect(401);
    const seen = await as(doctor, api().get('/api/portal/me/contact'));
    expect(seen.body).toEqual({
      phone: null,
      email: null,
      address: null,
      transferKey: '@llave-demo',
      hasTransferQr: true,
    });
  });

  it('becomes one numbered order however many times it is sent', async () => {
    const [first, again] = await Promise.all([
      send(doctor, order()).expect(201),
      send(doctor, order()).expect(201),
    ]);
    expect(first.body).toMatchObject({
      number: 'D001',
      total: 663_000, // 2 × 255.000 + 30 %
      mayChange: false,
    });
    expect(again.body.id).toBe(first.body.id);
    const mails = mailer.sent.filter((m) => m.subject.includes('D001'));
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain('@llave-demo');
    expect(mails[0].text).toContain('envía el modelo físico');
    expect(mails[0].text).not.toContain('Paciente');
    expect(keysOf(first.body as object)).toEqual([
      'dueDate',
      'id',
      'mayChange',
      'nextSteps',
      'number',
      'total',
    ]);
    orderId = first.body.id;
  });

  it('two clients at once never share a number', async () => {
    const sent = await Promise.all([
      send(doctor, order({ requestKey: key(2) })).expect(201),
      send(doctor, order({ requestKey: key(3) })).expect(201),
      send(other, order({ requestKey: key(4) }, { price: 90_000 })).expect(201),
    ]);
    expect(sent.map((r) => r.body.number as string).sort()).toEqual([
      'D002',
      'D003',
      'T001',
    ]);
  });

  it('reaches reception with everything the client said', async () => {
    const path = `/api/orders/${orderId}`;
    const seen = await e2e.asAdmin(api().get(path)).expect(200);
    expect(seen.body).toMatchObject({
      area: 'LAB',
      fromCatalog: true,
      priority: 'PRIME',
      client: 'Dra. Prueba',
      procedures: [
        {
          workType: 'Corona Demo',
          pieces: 2,
          teeth: '11,21',
          color: 'VITA A2',
          answers: { mounting: 'BOTH', implantTeeth: [11] },
          details: 'Sobre implante: 11, los demás sobre diente',
        },
      ],
    });
    const details = await e2e.asAdmin(api().get(`${path}/request`)).expect(200);
    expect(details.body).toMatchObject({
      observations: 'Ajustar oclusión\nCaso: envía el modelo físico.',
      paymentMethod: 'TRANSFER',
      patient: { name: 'Paciente Demo' },
      consent: { by: 'Dra. Prueba' },
    });
  });

  it('shows the technician what to do, never the patient', async () => {
    const board = await e2e
      .asTech(api().get('/api/production/board'))
      .expect(200);
    expect(JSON.stringify(board.body)).toContain('Sobre implante: 11');
    expect(JSON.stringify(board.body)).not.toContain('Paciente');
  });

  it('takes the scans of its own orders only', async () => {
    const upload = (token: string, name = 'Paciente.stl') =>
      as(token, api().post(`/api/portal/orders/${orderId}/files`)).attach(
        'file',
        SCAN,
        name,
      );
    expect((await upload(doctor).expect(201)).body.name).toBe('Paciente.stl');
    await upload(other).expect(404);
    await upload(doctor, 'virus.exe').expect(422);
    const brief = await e2e
      .asTech(api().get(`/api/orders/${orderId}/brief`))
      .expect(200);
    expect(brief.body.files).toMatchObject([
      { name: 'D001-archivo-1.stl', uploadedBy: null },
    ]);
  });

  it('each client follows only their own orders', async () => {
    const mine = '/api/portal/me/orders';
    await api().get(mine).expect(401);
    await e2e.asAdmin(api().get(mine)).expect(401);
    const list = await as(doctor, api().get(mine)).expect(200);
    expect(list.body.total).toBe(3);
    expect((await as(other, api().get(mine))).body.total).toBe(1);

    const path = `${mine}/${orderId}`;
    await as(other, api().get(path)).expect(404);
    await as(other, api().get(`${path}/invoice`)).expect(404);
    await e2e
      .asAdmin(api().post(`/api/orders/${orderId}/payments`))
      .send({ amount: 163_000, paidOn: '2026-12-01', method: 'CASH' })
      .expect(201);
    await as(doctor, api().get(`${path}/invoice`)).expect(404);
    await e2e
      .asAdmin(api().post(`/api/orders/${orderId}/invoices`))
      .expect(201);

    const seen = await as(doctor, api().get(path)).expect(200);
    expect(seen.body).toMatchObject({
      number: 'D001',
      state: 'RECEIVED',
      patient: { name: 'Paciente Demo' },
      total: 663_000,
      paid: 163_000,
      due: 500_000,
      payments: [{ amount: 163_000, method: 'CASH' }],
      files: [{ name: 'Paciente.stl' }],
      invoice: { version: 1, total: 663_000 },
    });
    expect(JSON.stringify(seen.body)).not.toContain('Tech');
    const pdf = await as(doctor, api().get(`${path}/invoice`)).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });

  it('a receipt waits until reception records the payment or says why not', async () => {
    const mine = `/api/portal/me/orders/${orderId}`;
    const staff = `/api/orders/${orderId}`;
    const send = (token: string, bytes = PIXEL) =>
      as(token, api().post(`${mine}/receipts`)).attach(
        'file',
        bytes,
        'Paciente.png',
      );
    await send(other).expect(404);
    await send(doctor, SCAN).expect(422);
    const first = (await send(doctor).expect(201)).body.id as string;
    const second = (await send(doctor).expect(201)).body.id as string;
    await e2e.asTech(api().get(`${staff}/client-receipts`)).expect(403);
    const waiting = await e2e
      .asAdmin(api().get('/api/payments/TO_REVIEW/orders'))
      .expect(200);
    expect(waiting.body.items).toMatchObject([{ number: 'D001' }]);
    const file = await e2e
      .asAdmin(api().get(`${staff}/client-receipts/${first}/file`))
      .expect(200);
    expect(file.body).toEqual(PIXEL);

    const pay = () =>
      e2e.asAdmin(api().post(`${staff}/payments`)).send({
        amount: 100_000,
        paidOn: '2026-12-02',
        method: 'TRANSFER',
        clientReceiptId: first,
      });
    expect((await pay().expect(201)).body.receipt).toEqual({
      name: 'Paciente.png',
      mimeType: 'image/png',
    });
    expect((await pay().expect(409)).body.code).toBe(
      'RECEIPT_ALREADY_REVIEWED',
    );
    const reject = (id: string) =>
      e2e
        .asAdmin(api().post(`${staff}/client-receipts/${id}/reject`))
        .send({ reason: 'No se lee el valor' });
    await reject(first).expect(409);
    await reject(second).expect(200);

    const seen = await as(doctor, api().get(mine)).expect(200);
    expect(seen.body.due).toBe(400_000);
    expect(seen.body.receipts).toMatchObject([
      { id: second, rejection: 'No se lee el valor' },
    ]);
    const counts = await e2e
      .asAdmin(api().get('/api/payments/counts'))
      .expect(200);
    expect(counts.body.TO_REVIEW).toBe(0);
  });

  it('my payments gathers all the orders of the client, and only theirs', async () => {
    const path = '/api/portal/me/payments';
    await api().get(path).expect(401);
    const { body } = await as(doctor, api().get(path)).expect(200);
    expect(body.payments).toMatchObject([
      { number: 'D001', amount: 100_000 },
      { number: 'D001', amount: 163_000 },
    ]);
    expect(body.owing).toContainEqual({
      orderId,
      number: 'D001',
      due: 400_000,
    });
    expect(JSON.stringify(body)).not.toMatch(/Paciente|Demo/);
    const theirs = await as(other, api().get(path)).expect(200);
    expect(theirs.body.payments).toEqual([]);
  });

  it('holds only a few receipts at a time', async () => {
    const send = () =>
      as(doctor, api().post(`/api/portal/me/orders/${orderId}/receipts`))
        .attach('file', PIXEL, 'pago.png')
        .then((r) => r.status);
    const sent = await Promise.all(Array.from({ length: 6 }, send));
    expect(sent.filter((s) => s === 201)).toHaveLength(5);
    expect(sent.filter((s) => s === 409)).toHaveLength(1);
  });

  it('the client answers a quote at the value they saw', async () => {
    const created = await as(doctor, api().get('/api/portal/me/orders'));
    const id = created.body.items.find(
      (o: { number: string }) => o.number === 'D002',
    ).id as string;
    const mine = `/api/portal/me/orders/${id}`;
    const work = await e2e.prisma.orderProcedure.findFirstOrThrow({
      where: { orderId: id },
    });
    await e2e.prisma.orderProcedure.update({
      where: { id: work.id },
      data: {
        unitPrice: 100_000,
        toQuote: true,
        quoted: true,
        authorization: 'PENDING_QUOTE',
      },
    });
    const answer = (token: string, amount: number) =>
      as(token, api().post(`${mine}/works/${work.id}/quote`)).send({
        answer: 'ACCEPTED',
        amount,
      });
    const { quote } = (await as(doctor, api().get(mine))).body.works[0];
    expect(quote).toEqual({ amount: 260_000 });
    await answer(other, 260_000).expect(404);
    await answer(doctor, 200_000).expect(409);
    await answer(doctor, 260_000).expect(204);
    await answer(doctor, 260_000).expect(422);

    const seen = await as(doctor, api().get(mine)).expect(200);
    expect(seen.body).toMatchObject({ total: 260_000, totalIsFinal: true });
    const change = await e2e.prisma.authorizationChange.findFirstOrThrow({
      where: { procedureId: work.id },
    });
    expect(change).toMatchObject({
      toStatus: 'AUTHORIZED',
      changedById: null,
    });
    const log = await e2e.prisma.auditEntry.findFirstOrThrow({
      where: { entityId: id, action: 'ORDER_QUOTE_ANSWERED' },
    });
    expect(log.after).toMatchObject({ answer: 'ACCEPTED', origin: 'CATALOG' });
  });

  it('the log says it came from the catalog, never who the patient is', async () => {
    const log = await e2e.prisma.auditEntry.findMany({
      where: { entityId: orderId },
    });
    expect(log.map((l) => l.action)).toContain('ORDER_CREATED');
    expect(JSON.stringify(log)).toContain('CATALOG');
    expect(JSON.stringify(log)).not.toContain('Paciente');
  });

  it('takes the gum that waits for the design as a work to quote', async () => {
    const text = { summary: '', description: '', note: null, facts: [] };
    const gum = await e2e
      .asAdmin(api().post('/api/products'))
      .send({
        category: 'CROWN',
        questions: 'GINGIVA',
        material: null,
        aestheticLevel: null,
        versions: {
          DENTAL_TECHNICIAN: {
            ...text,
            name: 'Encía Demo',
            price: 45_000,
            active: true,
          },
        },
      })
      .expect(201);
    const sent = await send(
      other,
      order({
        requestKey: randomUUID(),
        scanUse: 'MILLING',
        pendingCase: null,
        items: [
          {
            productId: gum.body.id,
            teeth: [],
            quantity: 1,
            color: null,
            answers: { waitsForDesign: true },
            price: null,
          },
        ],
      }),
    ).expect(201);
    expect(sent.body).toMatchObject({ total: 0, mayChange: true });
    const seen = await e2e.asAdmin(api().get(`/api/orders/${sent.body.id}`));
    expect(JSON.stringify(seen.body)).toContain('Esperar el diseño');
    const details = await e2e.asAdmin(
      api().get(`/api/orders/${sent.body.id}/request`),
    );
    expect(details.body.observations).toContain('Los STL son para fresado.');
  });
});
