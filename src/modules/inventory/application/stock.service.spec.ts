import { CatalogRepository } from './catalog-repository.js';
import { StockService } from './stock.service.js';
import {
  InMemoryCatalogs,
  InMemoryReferences,
  InMemoryStock,
} from './testing/in-memory-repositories.js';

async function setup() {
  const catalogs = new InMemoryCatalogs();
  const references = new InMemoryReferences();
  const stock = new InMemoryStock();
  const add = (
    kind: Parameters<CatalogRepository['create']>[0]['kind'],
    name: string,
  ) =>
    catalogs.rows.push({
      id: `${kind}-${name}`,
      kind,
      name,
      key: name.toLowerCase(),
      active: true,
    });
  add('MATERIAL', 'Zirconio');
  add('MATERIAL', 'PMMA');
  add('BRAND', 'Aidite');
  add('DISC_TYPE', 'Multicapa');
  add('COLOR', 'A2');
  add('COLOR', 'B1');
  const ref = (
    material: string,
    diameter: number,
    color: string,
    minStock: number | null,
  ) =>
    references.create({
      materialId: `MATERIAL-${material}`,
      brandId: 'BRAND-Aidite',
      discTypeId: 'DISC_TYPE-Multicapa',
      colorId: `COLOR-${color}`,
      diameter,
      height: 18,
      minStock,
      code: null,
    });
  const zr98 = await ref('Zirconio', 98, 'A2', 3);
  const zr95 = await ref('Zirconio', 95, 'B1', null);
  const pm98 = await ref('PMMA', 98, 'A2', 2);
  stock.counts.set(zr98.id, { available: 2, inUse: 1, retired: 4 });
  stock.counts.set(pm98.id, { available: 5, inUse: 0, retired: 0 });
  return {
    service: new StockService(references, stock, catalogs),
    references,
    stock,
    zr98,
    zr95,
    pm98,
  };
}

describe('StockService.list', () => {
  it('groups by reference with available, in use and retired, and flags low stock', async () => {
    const { service, zr98 } = await setup();
    const rows = await service.list({});
    const row = rows.find((r) => r.referenceId === zr98.id);
    expect(row).toEqual({
      referenceId: zr98.id,
      name: '98×18 A2',
      material: 'Zirconio',
      brand: 'Aidite',
      discType: 'Multicapa',
      available: 2,
      inUse: 1,
      retired: 4,
      minStock: 3,
      usesGeneralMin: false,
      lowStock: true,
    });
  });

  it('shows zeros for a reference that never had discs and never warns without a minimum', async () => {
    const { service, zr95 } = await setup();
    const row = (await service.list({})).find((r) => r.referenceId === zr95.id);
    expect(row).toMatchObject({
      available: 0,
      inUse: 0,
      retired: 0,
      minStock: null,
      lowStock: false,
    });
  });

  it('uses the general minimum only where the reference has none of its own', async () => {
    const { service, references, zr95, pm98 } = await setup();
    expect(await service.generalMinimum()).toEqual({ minStock: null });
    await service.setGeneralMinimum(6);
    expect(await service.generalMinimum()).toEqual({ minStock: 6 });
    const row = async (id: string) =>
      (await service.list({})).find((r) => r.referenceId === id);
    expect(await row(zr95.id)).toMatchObject({
      minStock: 6,
      usesGeneralMin: true,
      lowStock: true,
    });
    // El propio manda, aunque sea menor.
    expect(await row(pm98.id)).toMatchObject({
      minStock: 2,
      usesGeneralMin: false,
      lowStock: false,
    });
    // Un 0 propio deja la referencia sin aviso.
    await references.update(zr95.id, { minStock: 0 });
    expect(await row(zr95.id)).toMatchObject({ minStock: 0, lowStock: false });
  });

  it('does not warn when available meets the minimum', async () => {
    const { service, pm98 } = await setup();
    const row = (await service.list({})).find((r) => r.referenceId === pm98.id);
    expect(row?.lowStock).toBe(false);
  });

  it('filters by material, size and color', async () => {
    const { service } = await setup();
    expect(await service.list({ materialId: 'MATERIAL-PMMA' })).toHaveLength(1);
    expect(await service.list({ diameter: 98 })).toHaveLength(2);
    expect(
      await service.list({ diameter: 98, height: 18, colorId: 'COLOR-A2' }),
    ).toHaveLength(2);
    expect(await service.list({ colorId: 'COLOR-B1' })).toHaveLength(1);
  });

  it('can list only the references with low stock', async () => {
    const { service } = await setup();
    const rows = await service.list({ onlyLow: true });
    expect(rows.map((r) => r.name)).toEqual(['98×18 A2']);
    expect(rows[0].material).toBe('Zirconio');
  });

  it('leaves out deactivated references', async () => {
    const { service, references, zr95 } = await setup();
    await references.update(zr95.id, { active: false });
    expect(
      (await service.list({})).some((r) => r.referenceId === zr95.id),
    ).toBe(false);
  });
});
