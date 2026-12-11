import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { CatalogItem, CatalogKind } from '../domain/catalog.js';
import type {
  ReferenceIdentity,
  ReferenceRecord,
} from '../domain/reference.js';
import { CatalogRepository, type CatalogFilter } from './catalog-repository.js';
import {
  ReferenceRepository,
  type NewReference,
  type ReferenceFilter,
} from './reference-repository.js';
import { ReferencesService } from './references.service.js';

class InMemoryCatalogs extends CatalogRepository {
  readonly rows: CatalogItem[] = [];
  list(kind: CatalogKind, _f: CatalogFilter) {
    return Promise.resolve(this.rows.filter((i) => i.kind === kind));
  }
  findById(kind: CatalogKind, id: string) {
    return Promise.resolve(
      this.rows.find((i) => i.kind === kind && i.id === id) ?? null,
    );
  }
  findByKey(kind: CatalogKind, key: string) {
    return Promise.resolve(
      this.rows.find((i) => i.kind === kind && i.key === key) ?? null,
    );
  }
  create = () => Promise.reject(new Error('unused'));
  update = () => Promise.reject(new Error('unused'));
}

class InMemoryReferences extends ReferenceRepository {
  private nextId = 1;
  readonly rows: ReferenceRecord[] = [];
  list(f: ReferenceFilter) {
    return Promise.resolve(
      this.rows.filter(
        (r) =>
          (f.includeInactive || r.active) &&
          (!f.materialId || r.materialId === f.materialId) &&
          (!f.brandId || r.brandId === f.brandId) &&
          (!f.discTypeId || r.discTypeId === f.discTypeId) &&
          (!f.colorId || r.colorId === f.colorId),
      ),
    );
  }
  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }
  findByIdentity(i: ReferenceIdentity) {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.materialId === i.materialId &&
          r.brandId === i.brandId &&
          r.discTypeId === i.discTypeId &&
          r.colorId === i.colorId &&
          r.diameter === i.diameter &&
          r.height === i.height,
      ) ?? null,
    );
  }
  create(data: NewReference) {
    const row: ReferenceRecord = {
      ...data,
      id: `r${this.nextId++}`,
      active: true,
    };
    this.rows.push(row);
    return Promise.resolve(row);
  }
  update(
    id: string,
    patch: Partial<Pick<ReferenceRecord, 'minStock' | 'code' | 'active'>>,
  ) {
    const row = this.rows.find((r) => r.id === id)!;
    Object.assign(row, patch);
    return Promise.resolve(row);
  }
}

function setup() {
  const catalogs = new InMemoryCatalogs();
  const add = (kind: CatalogKind, name: string, active = true) => {
    const item = {
      id: `${kind}-${name}`,
      kind,
      name,
      key: name.toLowerCase(),
      active,
    };
    catalogs.rows.push(item);
    return item.id;
  };
  const ids = {
    zirconia: add('MATERIAL', 'Zirconio'),
    pmma: add('MATERIAL', 'PMMA'),
    aidite: add('BRAND', 'Aidite'),
    multi: add('DISC_TYPE', 'Multicapa'),
    a2: add('COLOR', 'A2'),
    b1: add('COLOR', 'B1'),
    oldBrand: add('BRAND', 'Antigua', false),
  };
  const service = new ReferencesService(new InMemoryReferences(), catalogs);
  const input = {
    materialId: ids.zirconia,
    brandId: ids.aidite,
    discTypeId: ids.multi,
    colorId: ids.a2,
    diameter: 98,
    height: 18,
  };
  return { service, ids, input };
}

describe('ReferencesService.create', () => {
  it('creates a reference and shows only its names and the short size', async () => {
    const { service, input } = setup();
    expect(
      await service.create({ ...input, minStock: 3, code: 'AID-98-18-A2' }),
    ).toEqual({
      id: expect.any(String),
      name: '98×18 A2',
      material: 'Zirconio',
      brand: 'Aidite',
      discType: 'Multicapa',
      minStock: 3,
      code: 'AID-98-18-A2',
      active: true,
    });
  });

  it('minimum stock and code are optional', async () => {
    const { service, input } = setup();
    expect(await service.create(input)).toMatchObject({
      minStock: null,
      code: null,
    });
  });

  it('refuses the same combination twice (409), but the color alone makes a new one', async () => {
    const { service, input, ids } = setup();
    await service.create(input);
    const error = await service.create(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'REFERENCE_EXISTS' });
    await expect(
      service.create({ ...input, colorId: ids.b1 }),
    ).resolves.toBeDefined();
  });

  it('refuses a catalog item that does not exist, is inactive or is of another kind', async () => {
    const { service, input, ids } = setup();
    for (const bad of [
      { brandId: 'nope' },
      { brandId: ids.oldBrand },
      { brandId: ids.zirconia }, // es un material, no una marca
    ]) {
      const error = await service
        .create({ ...input, ...bad })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BusinessRuleViolation);
      expect(error).toMatchObject({ code: 'CATALOG_ITEM_INVALID' });
    }
  });
});

describe('ReferencesService.list / get', () => {
  it('lists active references filtered by material, sorted by material, brand and size', async () => {
    const { service, input, ids } = setup();
    await service.create({ ...input, colorId: ids.b1 });
    await service.create(input);
    await service.create({ ...input, materialId: ids.pmma, diameter: 95 });
    expect((await service.list({})).map((r) => r.name)).toEqual([
      '95×18 A2',
      '98×18 A2',
      '98×18 B1',
    ]);
    expect(await service.list({ materialId: ids.pmma })).toHaveLength(1);
  });

  it('hides inactive references unless asked', async () => {
    const { service, input } = setup();
    const r = await service.create(input);
    await service.update(r.id, { active: false });
    expect(await service.list({})).toHaveLength(0);
    expect(await service.list({ includeInactive: true })).toHaveLength(1);
  });

  it('finds one and reports an unknown one as not found', async () => {
    const { service, input } = setup();
    const r = await service.create(input);
    expect(await service.get(r.id)).toMatchObject({ name: '98×18 A2' });
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFound);
  });
});

describe('ReferencesService.update', () => {
  it('changes minimum stock, code and active, never the identity', async () => {
    const { service, input } = setup();
    const r = await service.create(input);
    const updated = await service.update(r.id, { minStock: 5, code: 'X-1' });
    expect(updated).toMatchObject({
      minStock: 5,
      code: 'X-1',
      name: '98×18 A2',
    });
    expect(
      (await service.update(r.id, { minStock: null })).minStock,
    ).toBeNull();
  });

  it('reports an unknown reference as not found', async () => {
    const { service } = setup();
    await expect(
      service.update('nope', { active: false }),
    ).rejects.toBeInstanceOf(NotFound);
  });
});
