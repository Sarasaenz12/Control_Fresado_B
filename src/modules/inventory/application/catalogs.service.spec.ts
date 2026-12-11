import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { CatalogItem, CatalogKind } from '../domain/catalog.js';
import { CatalogRepository, type CatalogFilter } from './catalog-repository.js';
import { CatalogsService } from './catalogs.service.js';

/** Repositorio en memoria: lo único que se simula es la base de datos. */
class InMemoryCatalogRepository extends CatalogRepository {
  private nextId = 1;
  readonly rows: CatalogItem[] = [];

  list(kind: CatalogKind, filter: CatalogFilter) {
    return Promise.resolve(
      this.rows.filter(
        (i) =>
          i.kind === kind &&
          (filter.includeInactive || i.active) &&
          (!filter.q || i.key.includes(filter.q)),
      ),
    );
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
  create(data: Omit<CatalogItem, 'id' | 'active'>) {
    const item = { ...data, id: `c${this.nextId++}`, active: true };
    this.rows.push(item);
    return Promise.resolve(item);
  }
  update(
    id: string,
    patch: Partial<Pick<CatalogItem, 'name' | 'key' | 'active'>>,
  ) {
    const item = this.rows.find((i) => i.id === id)!;
    Object.assign(item, patch);
    return Promise.resolve(item);
  }
}

const setup = () => new CatalogsService(new InMemoryCatalogRepository());

describe('CatalogsService.create', () => {
  it('creates an active item and returns only id, name and active', async () => {
    expect(await setup().create('BRAND', '  Aidite ')).toEqual({
      id: expect.any(String),
      name: 'Aidite',
      active: true,
    });
  });

  it('refuses a duplicate in the same kind, ignoring case, accents and spacing', async () => {
    const service = setup();
    await service.create('MATERIAL', 'Zirconio');
    const error = await service
      .create('MATERIAL', ' ZIRCÓNIO ')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'CATALOG_ITEM_EXISTS' });
  });

  it('allows the same name in a different kind', async () => {
    const service = setup();
    await service.create('BRAND', 'Aidite');
    await expect(service.create('DISC_TYPE', 'Aidite')).resolves.toBeDefined();
  });
});

describe('CatalogsService.list', () => {
  it('lists only active items by default, sorted by name', async () => {
    const service = setup();
    await service.create('BRAND', 'Zirkonzahn');
    await service.create('BRAND', 'Aidite');
    const old = await service.create('BRAND', 'Antigua');
    await service.update('BRAND', old.id, { active: false });
    expect((await service.list('BRAND', {})).map((i) => i.name)).toEqual([
      'Aidite',
      'Zirkonzahn',
    ]);
    expect(await service.list('BRAND', { includeInactive: true })).toHaveLength(
      3,
    );
  });

  it('suggests by text, ignoring case and accents', async () => {
    const service = setup();
    await service.create('BRAND', 'Aidite');
    await service.create('BRAND', 'Amann Girrbach');
    expect(
      (await service.list('BRAND', { q: 'AM' })).map((i) => i.name),
    ).toEqual(['Amann Girrbach']);
  });
});

describe('CatalogsService.update', () => {
  it('renames an item and keeps its uniqueness check', async () => {
    const service = setup();
    const a = await service.create('BRAND', 'Aidite');
    await service.create('BRAND', 'Amann');
    expect(
      (await service.update('BRAND', a.id, { name: 'Aidite Plus' })).name,
    ).toBe('Aidite Plus');
    await expect(
      service.update('BRAND', a.id, { name: 'amann' }),
    ).rejects.toBeInstanceOf(Conflict);
  });

  it('allows a change of capitalization on itself', async () => {
    const service = setup();
    const a = await service.create('BRAND', 'aidite');
    expect((await service.update('BRAND', a.id, { name: 'Aidite' })).name).toBe(
      'Aidite',
    );
  });

  it('deactivates and reactivates instead of deleting', async () => {
    const service = setup();
    const a = await service.create('COLOR', 'a2');
    expect(
      (await service.update('COLOR', a.id, { active: false })).active,
    ).toBe(false);
    expect((await service.update('COLOR', a.id, { active: true })).active).toBe(
      true,
    );
  });

  it('reports an unknown item (or one of another kind) as not found', async () => {
    const service = setup();
    const a = await service.create('COLOR', 'A2');
    await expect(
      service.update('COLOR', 'nope', { active: false }),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(
      service.update('BRAND', a.id, { active: false }),
    ).rejects.toBeInstanceOf(NotFound);
  });
});

describe('CatalogsService.findOrCreate', () => {
  it('creates the item when it is new', async () => {
    const created = await setup().findOrCreate('SUPPLIER', ' Dental Mayor ');
    expect(created).toMatchObject({ name: 'Dental Mayor', active: true });
  });

  it('returns the existing item instead of duplicating it, ignoring case and spacing', async () => {
    const service = setup();
    const first = await service.create('SUPPLIER', 'Dental Mayor');
    const again = await service.findOrCreate('SUPPLIER', '  DENTAL   mayor');
    expect(again.id).toBe(first.id);
    expect(await service.list('SUPPLIER', {})).toHaveLength(1);
  });

  it('refuses to reuse an inactive item silently: the caller must reactivate it first', async () => {
    const service = setup();
    const first = await service.create('SUPPLIER', 'Dental Mayor');
    await service.update('SUPPLIER', first.id, { active: false });
    const error = await service
      .findOrCreate('SUPPLIER', 'dental mayor')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BusinessRuleViolation);
    expect(error).toMatchObject({ code: 'CATALOG_ITEM_INACTIVE' });
  });
});
