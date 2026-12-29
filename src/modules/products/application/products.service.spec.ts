import { InMemoryFileStorage } from '../../../common/storage/testing/in-memory-file-storage.js';
import { ProductsService, type VersionInput } from './products.service.js';
import { InMemoryProducts } from './testing/in-memory-products.js';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const version = (over: Partial<VersionInput> = {}): VersionInput => ({
  name: 'Corona de prueba',
  summary: '',
  description: 'Descripción',
  note: null,
  facts: [],
  price: 255000,
  active: true,
  ...over,
});
const crown = {
  category: 'CROWN',
  material: 'Zirconio',
  aestheticLevel: 4,
  position: null,
} as const;

function setup() {
  const repo = new InMemoryProducts();
  const storage = new InMemoryFileStorage();
  return {
    repo,
    storage,
    service: new ProductsService(repo, storage, 1024 * 1024),
  };
}
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'sin error',
    (e: { code: string }) => e.code,
  );

describe('ProductsService.create', () => {
  it('asks the usual questions of its category, unless Camila chooses others', async () => {
    const { service } = setup();
    const asked = async (
      over: Partial<Parameters<typeof service.create>[0]>,
      name: string,
    ) =>
      (
        await service.create({
          ...crown,
          versions: { DOCTOR: version({ name }) },
          ...over,
        })
      ).questions;
    expect(await asked({ category: 'VENEER' }, 'Carilla')).toBe('PER_TOOTH');
    expect(await asked({ category: 'PROVISIONAL' }, 'PMMA')).toBe(
      'PROVISIONAL',
    );
    expect(await asked({ category: 'SERVICE' }, 'Asesoría')).toBe('QUANTITY');
    expect(await asked({ questions: 'SUPPORT' }, 'Apoyo')).toBe('SUPPORT');
  });

  it('keeps one product with a version and a price per audience', async () => {
    const product = await setup().service.create({
      ...crown,
      versions: {
        DOCTOR: version(),
        DENTAL_TECHNICIAN: version({ name: 'Corona base*', price: 165000 }),
        PUBLIC: version({ price: undefined }),
      },
    });
    expect(product).toEqual({
      id: expect.any(String),
      category: 'CROWN',
      questions: 'CROWN',
      material: 'Zirconio',
      aestheticLevel: 4,
      position: null,
      hasPhoto: false,
      versions: {
        DOCTOR: {
          name: 'Corona de prueba',
          summary: '',
          description: 'Descripción',
          note: null,
          facts: [],
          active: true,
          price: 255000,
          quoteOnly: false,
        },
        DENTAL_TECHNICIAN: expect.objectContaining({
          name: 'Corona base*',
          price: 165000,
        }),
        // La versión pública no trae ningún dato de precio.
        PUBLIC: {
          name: 'Corona de prueba',
          summary: '',
          description: 'Descripción',
          note: null,
          facts: [],
          active: true,
        },
      },
    });
  });

  it('a null price means «A cotizar», separately for each audience', async () => {
    const { versions } = await setup().service.create({
      ...crown,
      versions: {
        DOCTOR: version({ price: null }),
        DENTAL_TECHNICIAN: version(),
      },
    });
    expect(versions.DOCTOR).toMatchObject({ price: null, quoteOnly: true });
    expect(versions.DENTAL_TECHNICIAN).toMatchObject({ quoteOnly: false });
    expect(versions.PUBLIC).toBeNull();
  });

  it('refuses a product without versions, a forgotten price and a public price', async () => {
    const { service, repo } = setup();
    const create = (versions: object) =>
      codeOf(service.create({ ...crown, versions }));
    expect(await create({})).toBe('PRODUCT_WITHOUT_VERSIONS');
    expect(await create({ DOCTOR: version({ price: undefined }) })).toBe(
      'PRODUCT_PRICE_REQUIRED',
    );
    expect(await create({ PUBLIC: version() })).toBe(
      'PRODUCT_PRICE_NOT_ALLOWED',
    );
    expect(repo.rows.size).toBe(0);
  });

  it('refuses a name already used for the same audience, but not for another', async () => {
    const { service } = setup();
    await service.create({ ...crown, versions: { DOCTOR: version() } });
    expect(
      await codeOf(
        service.create({
          ...crown,
          versions: { DOCTOR: version({ name: 'CORONA  de prueba' }) },
        }),
      ),
    ).toBe('PRODUCT_NAME_EXISTS');
    await service.create({
      ...crown,
      versions: { DENTAL_TECHNICIAN: version() },
    });
  });
});

describe('ProductsService: changes', () => {
  const withProduct = async () => {
    const ctx = setup();
    const { id } = await ctx.service.create({
      ...crown,
      versions: { DOCTOR: version(), DENTAL_TECHNICIAN: version() },
    });
    return { ...ctx, id };
  };

  it('changing the doctor price does not touch the dental technician price', async () => {
    const { service, id } = await withProduct();
    const { versions } = await service.saveVersion(
      id,
      'DOCTOR',
      version({ price: 270000 }),
    );
    expect(versions.DOCTOR).toMatchObject({ price: 270000 });
    expect(versions.DENTAL_TECHNICIAN).toMatchObject({ price: 255000 });
  });

  it('a version is switched off, not deleted', async () => {
    const { service, id } = await withProduct();
    await service.saveVersion(id, 'DOCTOR', version({ active: false }));
    expect((await service.get(id)).versions.DOCTOR).toMatchObject({
      active: false,
      price: 255000,
    });
  });

  it('updates the aesthetic level (stars) and clears it when it does not apply', async () => {
    const { service, id } = await withProduct();
    expect(await service.update(id, { aestheticLevel: 5 })).toMatchObject({
      aestheticLevel: 5,
      material: 'Zirconio',
    });
    expect(await service.update(id, { aestheticLevel: null })).toMatchObject({
      aestheticLevel: null,
    });
  });

  it('updates the category and the material', async () => {
    const { service, id } = await withProduct();
    expect(
      await service.update(id, { category: 'SERVICE', material: null }),
    ).toMatchObject({ category: 'SERVICE', material: null });
  });

  it('an unknown product is not found, in every operation', async () => {
    const { service } = setup();
    const calls = [
      service.get('nope'),
      service.update('nope', { material: null }),
      service.saveVersion('nope', 'DOCTOR', version()),
      service.setPhoto('nope', png),
      service.photo('nope'),
      service.removePhoto('nope'),
    ];
    expect(await Promise.all(calls.map(codeOf))).toEqual(
      calls.map(() => 'PRODUCT_NOT_FOUND'),
    );
  });

  it('sorts by category (catalog order) and then by name', async () => {
    const { service } = setup();
    const add = (category: 'CROWN' | 'SERVICE', name: string) =>
      service.create({
        category,
        material: null,
        aestheticLevel: null,
        position: null,
        versions: { DENTAL_TECHNICIAN: version({ name }) },
      });
    await add('SERVICE', 'Escáner');
    await add('CROWN', 'Corona Z');
    await add('CROWN', 'Corona A');
    expect(
      (await service.list()).map((p) => p.versions.DENTAL_TECHNICIAN?.name),
    ).toEqual(['Corona A', 'Corona Z', 'Escáner']);
  });
});

describe('ProductsService: photo', () => {
  const withProduct = async () => {
    const ctx = setup();
    const { id } = await ctx.service.create({
      ...crown,
      versions: { DOCTOR: version() },
    });
    return { ...ctx, id };
  };

  it('saves it, serves it and replaces it without leaving the old file', async () => {
    const { service, storage, id } = await withProduct();
    await service.setPhoto(id, png);
    expect((await service.get(id)).hasPhoto).toBe(true);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff]);
    await service.setPhoto(id, jpeg);
    expect(await service.photo(id)).toEqual({
      mimeType: 'image/jpeg',
      bytes: jpeg,
    });
    expect(storage.files.size).toBe(1);
  });

  it('refuses a file that is not an image and keeps the previous photo', async () => {
    const { service, id } = await withProduct();
    await service.setPhoto(id, png);
    expect(await codeOf(service.setPhoto(id, Buffer.from('%PDF-1.7')))).toBe(
      'PHOTO_TYPE_INVALID',
    );
    expect((await service.photo(id)).bytes).toEqual(png);
  });

  it('does not leave an orphan file when the product cannot be saved', async () => {
    const { service, storage, repo, id } = await withProduct();
    repo.setPhoto = () => Promise.reject(new Error('sin base'));
    await expect(service.setPhoto(id, png)).rejects.toThrow('sin base');
    expect(storage.files.size).toBe(0);
  });

  it('removes it; without a photo it answers not found', async () => {
    const { service, storage, id } = await withProduct();
    await service.setPhoto(id, png);
    await service.removePhoto(id);
    expect(storage.files.size).toBe(0);
    expect(await codeOf(service.photo(id))).toBe('PHOTO_NOT_FOUND');
    expect(await codeOf(service.removePhoto(id))).toBe('PHOTO_NOT_FOUND');
  });
});

describe('PriceList.priceOf', () => {
  it('finds the price of each audience by name, whatever the accents and case', async () => {
    const { service, repo } = setup();
    await service.create({
      ...crown,
      versions: {
        DOCTOR: version({ name: 'Corona Cerámica' }),
        DENTAL_TECHNICIAN: version({ name: 'Corona Cerámica', price: null }),
      },
    });
    expect(await repo.priceOf('DOCTOR', ' corona  ceramica ')).toBe(255000);
    expect(
      await repo.priceOf('DENTAL_TECHNICIAN', 'Corona Cerámica'),
    ).toBeNull();
    expect(await repo.priceOf('DOCTOR', 'Otra cosa')).toBeNull();
  });
  it('does not price a product that is no longer offered', async () => {
    const { service, repo } = setup();
    await service.create({
      ...crown,
      versions: { DOCTOR: version({ active: false }) },
    });
    expect(await repo.priceOf('DOCTOR', 'Corona de prueba')).toBeNull();
  });
});
