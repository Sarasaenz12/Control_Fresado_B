import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { CatalogsService } from './catalogs.service.js';
import { IntakesService } from './intakes.service.js';
import {
  InMemoryCatalogs,
  InMemoryIntakes,
  InMemoryReferences,
} from './testing/in-memory-repositories.js';

async function setup() {
  const catalogRepo = new InMemoryCatalogs();
  const references = new InMemoryReferences();
  const intakes = new InMemoryIntakes();
  const catalogs = new CatalogsService(catalogRepo);
  const service = new IntakesService(
    intakes,
    references,
    catalogRepo,
    catalogs,
  );

  const add = (kind: Parameters<CatalogsService['create']>[0], name: string) =>
    catalogRepo.rows.push({
      id: `${kind}-${name}`,
      kind,
      name,
      key: name.toLowerCase(),
      active: true,
    });
  add('MATERIAL', 'Zirconio');
  add('BRAND', 'Aidite');
  add('DISC_TYPE', 'Multicapa');
  add('COLOR', 'A2');
  const ref = (diameter: number, active = true) =>
    references
      .create({
        materialId: 'MATERIAL-Zirconio',
        brandId: 'BRAND-Aidite',
        discTypeId: 'DISC_TYPE-Multicapa',
        colorId: 'COLOR-A2',
        diameter,
        height: 18,
        minStock: null,
        code: null,
      })
      .then((r) => (active ? r : references.update(r.id, { active: false })));
  const r98 = await ref(98);
  const r95 = await ref(95);
  const retired = await ref(90, false);
  const input = {
    supplier: 'Dental Mayor',
    invoiceNumber: 'FE-100',
    date: '2026-12-10',
    items: [{ referenceId: r98.id, quantity: 5 }],
  };
  return { service, intakes, catalogRepo, r98, r95, retired, input };
}

describe('IntakesService.create', () => {
  it('records the intake and one available disc per unit, each linked to its intake and reference', async () => {
    const { service, intakes, r98, r95, input } = await setup();
    const view = await service.create({
      ...input,
      items: [
        { referenceId: r98.id, quantity: 5 },
        { referenceId: r95.id, quantity: 2 },
      ],
    });
    expect(view).toEqual({
      id: expect.any(String),
      supplier: 'Dental Mayor',
      invoiceNumber: 'FE-100',
      date: '2026-12-10',
      total: 7,
      attachment: null,
      items: [
        { referenceId: r98.id, name: '98×18 A2', quantity: 5 },
        { referenceId: r95.id, name: '95×18 A2', quantity: 2 },
      ],
    });
    expect(intakes.discs).toHaveLength(7);
    expect(
      intakes.discs.every(
        (d) => d.intakeId === view.id && d.status === 'AVAILABLE',
      ),
    ).toBe(true);
    expect(intakes.discs.filter((d) => d.referenceId === r98.id)).toHaveLength(
      5,
    );
  });

  it('adds a new supplier to the catalog and reuses an existing one regardless of case', async () => {
    const { service, catalogRepo, input } = await setup();
    await service.create(input);
    await service.create({
      ...input,
      supplier: '  DENTAL   mayor ',
      invoiceNumber: 'FE-101',
    });
    expect(catalogRepo.rows.filter((i) => i.kind === 'SUPPLIER')).toHaveLength(
      1,
    );
  });

  it('refuses the same invoice from the same supplier, however it is written', async () => {
    const { service, intakes, input } = await setup();
    await service.create(input);
    const error = await service
      .create({ ...input, supplier: 'dental mayor', invoiceNumber: ' fe-100 ' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'INVOICE_EXISTS' });
    expect(intakes.discs).toHaveLength(5); // la segunda no creó discos
  });

  it('allows the same invoice number from another supplier', async () => {
    const { service, input } = await setup();
    await service.create(input);
    await expect(
      service.create({ ...input, supplier: 'Otro Proveedor' }),
    ).resolves.toBeDefined();
  });

  it('rejects zero or negative quantities and creates nothing', async () => {
    const { service, intakes, r98, input } = await setup();
    for (const quantity of [0, -3]) {
      await expect(
        service.create({
          ...input,
          items: [{ referenceId: r98.id, quantity }],
        }),
      ).rejects.toBeInstanceOf(BusinessRuleViolation);
    }
    expect(intakes.discs).toHaveLength(0);
  });

  it('rejects an unknown or deactivated reference', async () => {
    const { service, retired, input } = await setup();
    for (const referenceId of ['nope', retired.id]) {
      const error = await service
        .create({ ...input, items: [{ referenceId, quantity: 1 }] })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BusinessRuleViolation);
      expect(error).toMatchObject({ code: 'REFERENCE_INVALID' });
    }
  });

  it('does not create the supplier when the intake is rejected', async () => {
    const { service, catalogRepo, input } = await setup();
    await service
      .create({
        ...input,
        supplier: 'Proveedor Fantasma',
        items: [{ referenceId: 'nope', quantity: 1 }],
      })
      .catch(() => undefined);
    expect(catalogRepo.rows.some((i) => i.kind === 'SUPPLIER')).toBe(false);
  });
});

describe('IntakesService.list / get', () => {
  it('lists intakes newest first with the supplier name and total', async () => {
    const { service, input } = await setup();
    await service.create({ ...input, date: '2026-12-01' });
    await service.create({
      ...input,
      invoiceNumber: 'FE-101',
      date: '2026-12-10',
    });
    expect(
      (await service.list()).map((i) => [i.invoiceNumber, i.supplier, i.total]),
    ).toEqual([
      ['FE-101', 'Dental Mayor', 5],
      ['FE-100', 'Dental Mayor', 5],
    ]);
  });

  it('gets one with its lines and reports an unknown one as not found', async () => {
    const { service, input } = await setup();
    const created = await service.create(input);
    expect((await service.get(created.id)).items).toHaveLength(1);
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFound);
  });
});
