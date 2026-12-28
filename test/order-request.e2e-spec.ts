import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { OrderSheetReader } from '../src/modules/orders/application/order-sheet-reader.js';
import { keysOf, PASSWORD, startE2eApp } from './helpers/e2e-app.js';

const SCAN = Buffer.from('solid demo');
const DRIVE = 'https://drive.google.com/open?id=demo';
/** Hoja falsa, con datos ficticios. */
const table = [
  [
    'N° orden',
    'Fecha',
    'Prioridad',
    'Estado de pago',
    'Nombre del doctor / responsable',
    'Detalle de la orden',
    'Nombre del paciente',
    'Medio de pago',
    'Sube tus archivos STL',
  ],
  [
    'D050',
    '14/11/2026 10:00',
    'Normal',
    'Pendiente',
    'Dra. Demo',
    '1 x Corona — $ 10.000\nPor definir: Apoyos según el diseño',
    'Paciente Hoja',
    'Efectivo',
    DRIVE,
  ],
];

describe('Order request (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  let orderId: string;
  const api = () => e2e.api();
  const leidy = (req: request.Test) =>
    req.set('Authorization', `Bearer ${reception}`);
  const path = (rest: string, id = orderId) => `/api/orders/${id}/${rest}`;
  const save = (body: object) => leidy(api().put(path('request'))).send(body);
  const upload = (name = 'Paciente Peña.stl') =>
    leidy(api().post(path('files'))).attach('file', SCAN, name);

  beforeAll(async () => {
    e2e = await startE2eApp([], (b) =>
      b
        .overrideProvider(OrderSheetReader)
        .useValue({ read: () => Promise.resolve(table) }),
    );
    await e2e.prisma.user.create({
      data: {
        email: 'leidy@test.lab',
        name: 'Leidy',
        role: 'RECEPTION',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    reception = (await e2e.login('leidy@test.lab')).body.accessToken;
    const tech = await e2e.prisma.user.findFirstOrThrow({
      where: { role: 'TECHNICIAN' },
    });
    const order = await e2e.prisma.order.create({
      data: {
        number: 'D001',
        client: 'Dra. Prueba',
        area: 'LAB',
        technicianId: tech.id,
        procedures: { create: { workType: 'Corona', pieces: 1 } },
      },
    });
    orderId = order.id;
  });
  afterAll(() => e2e.close());

  it('keeps the patient away from the technician', async () => {
    await api().get(path('request')).expect(401);
    await e2e.asTech(api().get(path('request'))).expect(403);
    await e2e.asTech(api().put(path('request'))).expect(403);
    await e2e.asTech(api().post(path('files'))).expect(403);
  });

  it('saves the request with its consent, and the log never says who the patient is', async () => {
    const body = {
      observations: '  Ajustar oclusión ',
      paymentMethod: 'TRANSFER',
      patient: { name: 'Paciente Demo', identification: '' },
    };
    const refused = await save(body).expect(422);
    expect(refused.body.code).toBe('PATIENT_CONSENT_REQUIRED');
    const saved = (await save({ ...body, consent: true }).expect(200)).body;
    expect(saved).toMatchObject({
      observations: 'Ajustar oclusión',
      paymentMethod: 'TRANSFER',
      patient: { name: 'Paciente Demo', identification: null },
      consent: { by: 'Leidy' },
    });
    expect((await leidy(api().get(path('request'))).expect(200)).body).toEqual(
      saved,
    );
    const log = await e2e.prisma.auditEntry.findMany();
    expect(log.map((e) => e.action)).toContain('ORDER_REQUEST_UPDATED');
    expect(JSON.stringify(log)).not.toContain('Paciente Demo');
    await save({ ...body, paymentMethod: 'CARD', consent: true }).expect(400);
  });

  it('gives the technician the files without their name; the office sees it', async () => {
    const file = (await upload().expect(201)).body;
    expect(file).toMatchObject({ position: 1, name: 'Paciente Peña.stl' });
    const brief = (await e2e.asTech(api().get(path('brief'))).expect(200)).body;
    expect(keysOf(brief)).toEqual(['files', 'observations']);
    expect(JSON.stringify(brief)).not.toContain('Paciente');
    const res = await e2e
      .asTech(api().get(path(`files/${file.id}/file`)))
      .expect(200);
    expect(res.headers['content-disposition']).toContain('D001-archivo-1.stl');
    expect(res.headers['content-type']).toContain('application/octet-stream');
    expect(res.body).toEqual(SCAN);
  });

  it('two uploads at once get different numbers, and a removed one is not reused', async () => {
    const both = await Promise.all([upload(), upload()]);
    expect(new Set(both.map((r) => r.body.position))).toEqual(new Set([2, 3]));
    const last = both.find((r) => r.body.position === 3)!.body.id;
    const remove = () =>
      leidy(api().post(path(`files/${last}/remove`))).send({
        reason: 'Era de otro caso',
      });
    await remove().expect(204);
    await remove().expect(404);
    expect((await upload().expect(201)).body.position).toBe(4);
    const row = await e2e.prisma.orderFile.findUniqueOrThrow({
      where: { id: last },
    });
    expect([row.name, row.fileKey]).toEqual([null, null]);
  });

  it('stops at the maximum of files', async () => {
    await e2e.prisma.orderFile.createMany({
      data: Array.from({ length: 17 }, (_, i) => ({
        orderId,
        position: 10 + i,
        url: DRIVE,
      })),
    });
    expect((await upload().expect(409)).body.code).toBe('ORDER_FILES_FULL');
  });

  it('brings patient, payment method and links from the sheet once', async () => {
    const sync = () => e2e.asAdmin(api().post('/api/orders/sync')).expect(200);
    await sync();
    await sync();
    const { id } = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: 'D050' },
    });
    expect(
      (await leidy(api().get(path('request', id))).expect(200)).body,
    ).toEqual({
      observations: 'Por definir (sin cantidad): Apoyos según el diseño',
      paymentMethod: 'CASH',
      patient: { name: 'Paciente Hoja', identification: null },
      consent: null,
    });
    const { files } = (await leidy(api().get(path('brief', id))).expect(200))
      .body;
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ url: DRIVE, name: null, position: 1 });
    // Un enlace no es un archivo de Vantia: no se descarga por aquí.
    await leidy(api().get(path(`files/${files[0].id}/file`, id))).expect(404);
  });
});
