import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { CatalogsService } from './catalogs.service.js';
import { InventoryImportService } from './inventory-import.service.js';
import { IntakesService } from './intakes.service.js';
import { ReferencesService } from './references.service.js';
import {
  InMemoryCatalogs,
  InMemoryIntakes,
  InMemoryReferences,
  InMemorySheets,
} from './testing/in-memory-repositories.js';

const XLSX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);

/** Hoja sintética: bloque «ST» (2 filas OK + 1 sin número de factura) y bloque «DUO» sin mapear. */
const grid = [
  [null, 'ST', null, null, 'DUO', null],
  [null, 'TAMAÑO', '# FACTURA', null, 'TAMAÑO', '# FACTURA'],
  [1, '98X18A2', 'MASTERDENT 5317', 1, '98X20A2', 'MASTERDENT 5317'],
  [2, '98x18 a2', 'masterdent 5317', 2, null, null],
  [3, '95X18B1', 'MASTERDENT', 3, null, null],
  [4, '95X18Z9', 'MACRODENT 100', 4, null, null],
  [5, '95X18A2', 'MACRODENT 100', 5, null, null],
];

async function setup() {
  const catalogRepo = new InMemoryCatalogs();
  const references = new InMemoryReferences();
  const intakes = new InMemoryIntakes();
  const sheets = new InMemorySheets();
  sheets.sheets = [grid];
  const catalogs = new CatalogsService(catalogRepo);
  const refService = new ReferencesService(references, catalogRepo);
  const intakeService = new IntakesService(
    intakes,
    references,
    catalogRepo,
    catalogs,
  );
  const service = new InventoryImportService(
    sheets,
    catalogRepo,
    references,
    refService,
    intakes,
    intakeService,
    1_000_000,
  );
  const id = async (
    kind: 'MATERIAL' | 'BRAND' | 'DISC_TYPE' | 'COLOR',
    name: string,
  ) => (await catalogs.create(kind, name)).id;
  const mapping = {
    materialId: await id('MATERIAL', 'Zirconio'),
    brandId: await id('BRAND', 'Aidite'),
    discTypeId: await id('DISC_TYPE', 'ST'),
  };
  for (const color of ['A2', 'B1']) await id('COLOR', color);
  const options = { date: '2026-12-10', mappings: { ST: mapping } };
  return {
    service,
    intakes,
    references,
    catalogRepo,
    sheets,
    options,
    mapping,
  };
}

describe('InventoryImportService.preview', () => {
  it('shows what would be imported without writing anything', async () => {
    const { service, intakes, references, catalogRepo, options } =
      await setup();
    const preview = await service.preview(XLSX, options);

    expect(preview.blocks).toEqual([
      { title: 'ST', rows: 5, mapped: true },
      { title: 'DUO', rows: 1, mapped: false },
    ]);
    expect(preview.intakes).toEqual([
      {
        supplier: 'MASTERDENT',
        invoiceNumber: '5317',
        total: 2,
        alreadyImported: false,
        items: [{ name: '98×18 A2', quantity: 2, newReference: true }],
      },
      {
        supplier: 'MACRODENT',
        invoiceNumber: '100',
        total: 1,
        alreadyImported: false,
        items: [{ name: '95×18 A2', quantity: 1, newReference: true }],
      },
    ]);
    expect(preview.totals).toEqual({
      rows: 6,
      ready: 3,
      review: 3,
      alreadyImported: 0,
    });
    // no escribió nada
    expect(intakes.rows).toHaveLength(0);
    expect(references.rows).toHaveLength(0);
    expect(catalogRepo.rows.some((i) => i.kind === 'SUPPLIER')).toBe(false);
  });

  it('puts what it cannot understand in a review queue with the reason and the Excel row', async () => {
    const { service, options } = await setup();
    const { review } = await service.preview(XLSX, options);
    expect(review).toEqual([
      {
        row: 5,
        block: 'ST',
        reason: 'INVOICE_NUMBER_MISSING',
        size: '95X18B1',
        invoice: 'MASTERDENT',
      },
      {
        row: 6,
        block: 'ST',
        reason: 'COLOR_UNKNOWN',
        size: '95X18Z9',
        invoice: 'MACRODENT 100',
      },
      {
        row: 3,
        block: 'DUO',
        reason: 'BLOCK_UNMAPPED',
        size: '98X20A2',
        invoice: 'MASTERDENT 5317',
      },
    ]);
  });

  it('rejects a mapping to a deactivated or unknown catalog item', async () => {
    const { service, options } = await setup();
    const bad = {
      date: options.date,
      mappings: { ST: { ...options.mappings.ST, brandId: 'nope' } },
    };
    await expect(service.preview(XLSX, bad)).rejects.toMatchObject({
      code: 'CATALOG_ITEM_INVALID',
    });
  });

  it.each([
    ['not an xlsx', Buffer.from('hola mundo')],
    ['empty', Buffer.alloc(0)],
  ])('rejects a file that is %s', async (_n, bytes) => {
    const { service, options } = await setup();
    await expect(service.preview(bytes, options)).rejects.toMatchObject({
      code: 'IMPORT_FILE_INVALID',
    });
  });

  it('rejects a corrupt xlsx and an oversized file', async () => {
    const { service, sheets, options } = await setup();
    sheets.sheets = null;
    await expect(service.preview(XLSX, options)).rejects.toBeInstanceOf(
      BusinessRuleViolation,
    );
    sheets.sheets = [grid];
    const big = Buffer.concat([XLSX, Buffer.alloc(1_000_001)]);
    await expect(service.preview(big, options)).rejects.toMatchObject({
      code: 'IMPORT_FILE_TOO_LARGE',
    });
  });
});

describe('InventoryImportService.apply', () => {
  it('creates one intake per supplier invoice, the references it needs and one disc per row', async () => {
    const { service, intakes, references, catalogRepo, options } =
      await setup();
    const result = await service.apply(XLSX, options);

    expect(result).toEqual({
      intakesCreated: 2,
      discsCreated: 3,
      referencesCreated: 2,
      alreadyImported: 0,
      review: 3,
    });
    expect(references.rows).toHaveLength(2);
    expect(intakes.rows.map((r) => r.invoiceNumber)).toEqual(['5317', '100']);
    expect(intakes.discs).toHaveLength(3);
    expect(
      catalogRepo.rows.filter((i) => i.kind === 'SUPPLIER').map((i) => i.name),
    ).toEqual(['MASTERDENT', 'MACRODENT']);
    expect(intakes.rows[0].date).toBe('2026-12-10');
  });

  it('never creates anything for the rows in the review queue', async () => {
    const { service, intakes, references, options } = await setup();
    await service.apply(XLSX, options);
    // solo las 3 filas válidas: 98×18 A2 (2 discos) y 95×18 A2 (1); nada de B1, Z9 ni del bloque sin asignar
    expect(references.rows.map((r) => r.diameter).sort()).toEqual([95, 98]);
    expect(intakes.discs).toHaveLength(3);
  });

  it('importing the same file twice does not duplicate anything', async () => {
    const { service, intakes, references, options } = await setup();
    await service.apply(XLSX, options);
    const again = await service.apply(XLSX, options);
    expect(again).toEqual({
      intakesCreated: 0,
      discsCreated: 0,
      referencesCreated: 0,
      alreadyImported: 2,
      review: 3,
    });
    expect(intakes.rows).toHaveLength(2);
    expect(intakes.discs).toHaveLength(3);
    expect(references.rows).toHaveLength(2);
    const preview = await service.preview(XLSX, options);
    expect(preview.totals.alreadyImported).toBe(2);
    expect(preview.intakes.every((i) => i.alreadyImported)).toBe(true);
  });

  it('reuses an existing reference instead of creating it again', async () => {
    const { service, references, catalogRepo, mapping, options } =
      await setup();
    const color = catalogRepo.rows.find(
      (i) => i.kind === 'COLOR' && i.name === 'A2',
    )!;
    await references.create({
      ...mapping,
      colorId: color.id,
      diameter: 98,
      height: 18,
      minStock: 5,
      code: null,
    });
    const preview = await service.preview(XLSX, options);
    expect(preview.intakes[0].items[0].newReference).toBe(false);
    const result = await service.apply(XLSX, options);
    expect(result.referencesCreated).toBe(1);
    expect(references.rows).toHaveLength(2);
    expect(references.rows.find((r) => r.diameter === 98)?.minStock).toBe(5); // no se pisa lo que ya había
  });

  it('sends rows of a deactivated reference to review', async () => {
    const { service, references, catalogRepo, mapping, options } =
      await setup();
    const color = catalogRepo.rows.find(
      (i) => i.kind === 'COLOR' && i.name === 'A2',
    )!;
    const ref = await references.create({
      ...mapping,
      colorId: color.id,
      diameter: 98,
      height: 18,
      minStock: null,
      code: null,
    });
    await references.update(ref.id, { active: false });
    const { review } = await service.preview(XLSX, options);
    expect(
      review.filter((r) => r.reason === 'REFERENCE_INACTIVE').map((r) => r.row),
    ).toEqual([3, 4]);
  });
});
