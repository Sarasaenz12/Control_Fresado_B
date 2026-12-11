import type request from 'supertest';
import { startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const INTAKES = '/api/inventory/intakes';

const pdf = Buffer.from('%PDF-1.7 factura de prueba');
const png = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);

describe('Intake attachments (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let url: string;

  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const addCatalog = async (kind: string, name: string) =>
    (
      await asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const upload = (bytes: Buffer, filename: string) =>
    asAdmin(api().put(url)).attach('file', bytes, { filename });

  beforeAll(async () => {
    e2e = await startE2eApp();
    const base = {
      materialId: await addCatalog('materials', 'Zirconio'),
      brandId: await addCatalog('brands', 'Aidite'),
      discTypeId: await addCatalog('disc-types', 'Multicapa'),
      colorId: await addCatalog('colors', 'A2'),
      height: 18,
      diameter: 98,
    };
    const ref = (
      await asAdmin(api().post('/api/inventory/references'))
        .send(base)
        .expect(201)
    ).body.id as string;
    const intake = await asAdmin(api().post(INTAKES))
      .send({
        supplier: 'Dental Mayor',
        invoiceNumber: 'A-1',
        date: '2026-12-10',
        items: [{ referenceId: ref, quantity: 1 }],
      })
      .expect(201);
    url = `${INTAKES}/${intake.body.id as string}/attachment`;
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403), for upload and download', async () => {
    await api().get(url).expect(401);
    await e2e.asTech(api().get(url)).expect(403);
    await e2e
      .asTech(api().put(url))
      .attach('file', pdf, { filename: 'f.pdf' })
      .expect(403);
  });

  it('has no attachment at first', async () => {
    await asAdmin(api().get(url)).expect(404);
  });

  it('uploads a PDF, shows it in the intake and downloads the same bytes', async () => {
    const res = await upload(pdf, 'factura 1.pdf').expect(200);
    expect(res.body).toEqual({
      name: 'factura 1.pdf',
      mimeType: 'application/pdf',
      size: pdf.length,
    });

    const detail = await asAdmin(
      api().get(url.replace('/attachment', '')),
    ).expect(200);
    expect(detail.body.attachment).toEqual(res.body);

    const file = await asAdmin(
      api()
        .get(url)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        }),
    ).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['content-disposition']).toContain('attachment');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect((file.body as Buffer).equals(pdf)).toBe(true);
  });

  it('rejects a disguised file, an empty one, a missing field and one over the limit', async () => {
    const fake = await upload(Buffer.from('MZ not a pdf'), 'virus.pdf').expect(
      422,
    );
    expect(fake.body.code).toBe('ATTACHMENT_TYPE_INVALID');
    expect(
      (await upload(Buffer.alloc(0), 'vacio.pdf').expect(422)).body.code,
    ).toBe('ATTACHMENT_EMPTY');
    const big = Buffer.concat([pdf, Buffer.alloc(3000)]);
    expect((await upload(big, 'grande.pdf').expect(422)).body.code).toBe(
      'ATTACHMENT_TOO_LARGE',
    );
    expect((await asAdmin(api().put(url)).expect(422)).body.code).toBe(
      'ATTACHMENT_MISSING',
    );
  });

  it('replaces the file with an image, then removes it', async () => {
    const res = await upload(png, 'foto.png').expect(200);
    expect(res.body.mimeType).toBe('image/png');
    await asAdmin(api().delete(url)).expect(204);
    await asAdmin(api().get(url)).expect(404);
    await asAdmin(api().delete(url)).expect(404);
  });

  it('reports an unknown intake as 404', async () => {
    const unknown = `${INTAKES}/123e4567-e89b-12d3-a456-426614174000/attachment`;
    await asAdmin(api().get(unknown)).expect(404);
    await asAdmin(api().put(unknown))
      .attach('file', pdf, { filename: 'f.pdf' })
      .expect(404);
  });
});
