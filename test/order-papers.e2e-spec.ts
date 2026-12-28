import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { extractText, getDocumentProxy } from 'unpdf';
import { keysOf, PASSWORD, startE2eApp } from './helpers/e2e-app.js';

const PROFILE = '/api/lab-profile';

/** Cuerpo binario de la respuesta. */
const binary = (req: request.Test) =>
  req.buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  });

const textOf = async (bytes: Buffer) => {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text.replace(/\s+/g, ' ');
};

describe('Order papers (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  let orderId: string;
  const api = () => e2e.api();
  const leidy = (req: request.Test) =>
    req.set('Authorization', `Bearer ${reception}`);
  const pdf = async (path: string) =>
    textOf((await binary(leidy(api().get(path))).expect(200)).body as Buffer);
  const issue = () => leidy(api().post(`/api/orders/${orderId}/invoices`));

  beforeAll(async () => {
    e2e = await startE2eApp();
    await e2e.prisma.user.create({
      data: {
        email: 'leidy@test.lab',
        name: 'Leidy',
        role: 'RECEPTION',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    reception = (await e2e.login('leidy@test.lab')).body.accessToken;
    // Datos ficticios.
    const order = await e2e.prisma.order.create({
      data: {
        number: 'D001',
        client: 'Dra. Prueba',
        area: 'LAB',
        clientRecord: {
          create: { code: 'CD007', name: 'Dra. Prueba', type: 'DOCTOR' },
        },
        procedures: {
          create: { workType: 'Corona', pieces: 1, unitPrice: 300_000 },
        },
      },
    });
    orderId = order.id;
  });
  afterAll(() => e2e.close());

  it('is for Camila and Leidy; the lab technician gets nothing (403)', async () => {
    await api().get(`/api/orders/${orderId}/invoices`).expect(401);
    for (const path of ['invoices', 'price-ticket', 'work-order']) {
      await e2e.asTech(api().get(`/api/orders/${orderId}/${path}`)).expect(403);
    }
    await e2e.asTech(api().post(`/api/orders/${orderId}/invoices`)).expect(403);
  });

  it('keeps each invoice as it was issued, and the next one is a new version', async () => {
    const first = await issue().expect(201);
    expect(keysOf(first.body)).toEqual([
      'id',
      'issuedAt',
      'issuedBy',
      'mayChange',
      'total',
      'version',
    ]);
    expect(first.body).toMatchObject({
      version: 1,
      total: 300_000,
      issuedBy: 'Leidy',
      mayChange: false,
    });
    await e2e.prisma.orderProcedure.updateMany({
      where: { orderId },
      data: { unitPrice: 450_000 },
    });
    const second = await issue().expect(201);
    expect(second.body).toMatchObject({ version: 2, total: 450_000 });

    const list = await leidy(
      api().get(`/api/orders/${orderId}/invoices`),
    ).expect(200);
    expect(list.body.map((i: { version: number }) => i.version)).toEqual([
      1, 2,
    ]);
    const file = (id: string) =>
      pdf(`/api/orders/${orderId}/invoices/${id}/file`);
    expect(await file(first.body.id)).toContain('$ 300.000');
    expect(await file(second.body.id)).toContain('D001 · versión 2');
  });

  it('two people at once do not get the same version', async () => {
    const statuses = (await Promise.all([issue(), issue(), issue()])).map(
      (r) => r.status,
    );
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    const { body } = await leidy(
      api().get(`/api/orders/${orderId}/invoices`),
    ).expect(200);
    expect(body).toHaveLength(2 + statuses.filter((s) => s === 201).length);
  });

  it('draws the two tickets from the order as it is now', async () => {
    expect(await pdf(`/api/orders/${orderId}/price-ticket`)).toContain(
      'TOTAL: $ 450.000',
    );
    const work = await pdf(`/api/orders/${orderId}/work-order`);
    expect(work).toContain('CD007');
    expect(work).not.toMatch(/Dra\.|\$/);
  });

  it('answers 404 for another order and issues nothing for a cancelled one', async () => {
    const { body } = await leidy(
      api().get(`/api/orders/${orderId}/invoices`),
    ).expect(200);
    const { id: cancelledById } = await e2e.prisma.user.findFirstOrThrow();
    const other = await e2e.prisma.order.create({
      data: {
        number: '00002',
        client: 'Otro',
        area: 'LAB',
        cancelledAt: new Date(),
        cancelReason: 'Prueba',
        cancelledById,
        procedures: { create: { workType: 'Corona', pieces: 1 } },
      },
    });
    await leidy(
      api().get(`/api/orders/${other.id}/invoices/${body[0].id}/file`),
    ).expect(404);
    const refused = await leidy(
      api().post(`/api/orders/${other.id}/invoices`),
    ).expect(422);
    expect(refused.body.code).toBe('ORDER_CANCELLED');
  });

  it('only Camila writes the data of VANTIA, and the next paper carries it', async () => {
    await leidy(api().put(PROFILE)).send({ name: 'X' }).expect(403);
    const before = await e2e.asAdmin(api().get(PROFILE)).expect(200);
    expect(before.body).toMatchObject({
      name: 'VANTIA',
      phone: null,
      hasLogo: false,
    });
    await e2e.asAdmin(api().put(PROFILE)).send({ name: ' ' }).expect(400);
    const saved = await e2e
      .asAdmin(api().put(PROFILE))
      .send({ name: 'VANTIA', phone: ' 300  000 0000 ' })
      .expect(200);
    expect(saved.body).toMatchObject({
      phone: '300 000 0000',
      footerNote: null,
      transferKey: null,
    });
    expect(await pdf(`/api/orders/${orderId}/price-ticket`)).toContain(
      'Tel. 300 000 0000',
    );
  });

  it('refuses a logo that would break the papers', async () => {
    await e2e.asAdmin(api().get(`${PROFILE}/logo`)).expect(404);
    const refused = await e2e
      .asAdmin(api().put(`${PROFILE}/logo`))
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'logo.jpg')
      .expect(422);
    expect(refused.body.code).toBe('LOGO_INVALID');
    await pdf(`/api/orders/${orderId}/work-order`);
  });

  it('leaves its trace in the history of the order', async () => {
    const audit = await e2e.prisma.auditEntry.findFirst({
      where: { action: 'ORDER_INVOICE_ISSUED', entityId: orderId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audit?.after).toEqual({ version: 1, total: 300_000 });
  });
});
