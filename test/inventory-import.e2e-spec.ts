import writeXlsxFile from 'write-excel-file/node';
import type request from 'supertest';
import { startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const PREVIEW = '/api/inventory/import/preview';
const APPLY = '/api/inventory/import/apply';

/** Excel sintético con la forma del de Camila (sin datos reales). */
async function sampleXlsx() {
  const cell = (value: string | number | null) =>
    value === null ? null : { value };
  const data = [
    [null, cell('ST'), null, null, null], // el título va en la columna anterior a «TAMAÑO»
    [null, null, cell('TAMAÑO'), cell('# FACTURA'), null],
    [cell(1), null, cell('98X18A2'), cell('MASTERDENT 5317'), null],
    [cell(2), null, cell('98x18 a2'), cell('masterdent 5317'), null],
    [cell(3), null, cell('95X18B1'), cell('MASTERDENT'), null],
    [cell(4), null, cell('95X18Z9'), cell('MACRODENT 100'), null],
  ];
  const buffer = await writeXlsxFile(data as never).toBuffer();
  return Buffer.from(buffer);
}

describe('Inventory import (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let mappings: string;
  let xlsx: Buffer;

  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const addCatalog = async (kind: string, name: string) =>
    (
      await asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const send = (
    path: string,
    fields: Record<string, string> = {},
    file: Buffer | null = xlsx,
  ) => {
    let req = asAdmin(api().post(path))
      .field('date', '2026-12-10')
      .field('mappings', mappings);
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return file
      ? req.attach('file', file, { filename: 'inventario.xlsx' })
      : req;
  };
  const count = async () => ({
    intakes: await e2e.prisma.intake.count(),
    discs: await e2e.prisma.disc.count(),
    references: await e2e.prisma.discReference.count(),
  });

  beforeAll(async () => {
    e2e = await startE2eApp();
    mappings = JSON.stringify({
      ST: {
        materialId: await addCatalog('materials', 'Zirconio'),
        brandId: await addCatalog('brands', 'Aidite'),
        discTypeId: await addCatalog('disc-types', 'ST'),
      },
    });
    await addCatalog('colors', 'A2');
    await addCatalog('colors', 'B1');
    xlsx = await sampleXlsx();
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await api().post(PREVIEW).expect(401);
    await e2e.asTech(api().post(PREVIEW)).expect(403);
  });

  it('previews without writing anything', async () => {
    const res = await send(PREVIEW).expect(201);
    expect(res.body.blocks).toEqual([{ title: 'ST', rows: 4, mapped: true }]);
    expect(res.body.intakes).toHaveLength(1);
    expect(res.body.intakes[0]).toMatchObject({
      supplier: 'MASTERDENT',
      invoiceNumber: '5317',
      total: 2,
      alreadyImported: false,
    });
    expect(res.body.review.map((r: { reason: string }) => r.reason)).toEqual([
      'INVOICE_NUMBER_MISSING',
      'COLOR_UNKNOWN',
    ]);
    expect(await count()).toEqual({ intakes: 0, discs: 0, references: 0 });
  });

  it('refuses to apply without explicit confirmation', async () => {
    await send(APPLY).expect(400);
    await send(APPLY, { confirm: 'false' }).expect(400);
    expect(await count()).toEqual({ intakes: 0, discs: 0, references: 0 });
  });

  it('applies on confirmation; importing again changes nothing', async () => {
    const first = await send(APPLY, { confirm: 'true' }).expect(201);
    expect(first.body).toEqual({
      intakesCreated: 1,
      discsCreated: 2,
      referencesCreated: 1,
      alreadyImported: 0,
      review: 2,
    });
    expect(await count()).toEqual({ intakes: 1, discs: 2, references: 1 });

    const again = await send(APPLY, { confirm: 'true' }).expect(201);
    expect(again.body).toEqual({
      intakesCreated: 0,
      discsCreated: 0,
      referencesCreated: 0,
      alreadyImported: 1,
      review: 2,
    });
    expect(await count()).toEqual({ intakes: 1, discs: 2, references: 1 });
  });

  it('rejects a missing file, a non-Excel file and invalid mappings', async () => {
    expect((await send(PREVIEW, {}, null).expect(422)).body.code).toBe(
      'IMPORT_FILE_MISSING',
    );
    expect(
      (await send(PREVIEW, {}, Buffer.from('no soy excel')).expect(422)).body
        .code,
    ).toBe('IMPORT_FILE_INVALID');
    await asAdmin(api().post(PREVIEW))
      .field('date', '2026-12-10')
      .field('mappings', 'no-json')
      .attach('file', xlsx, { filename: 'x.xlsx' })
      .expect(400);
  });
});
