import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { FileStorage } from '../../../common/storage/file-storage.js';
import { detectFileType } from '../../../common/storage/file-type.js';
import {
  AUDIENCES,
  findPhotoProblem,
  findPriceProblem,
  isQuoteOnly,
  normalizeVersion,
  PRODUCT_CATEGORIES,
  type Audience,
  type NormalizedVersion,
  type ProductCategory,
  type VersionContent,
} from '../domain/product.js';
import {
  ProductRepository,
  type ProductData,
  type ProductRecord,
} from './product-repository.js';

/** Una versión como llega: el precio ausente se distingue de nulo («A cotizar»). */
export type VersionInput = Omit<VersionContent, 'price'> & {
  price?: number | null;
};

/** Versión que sale por la API. La pública no trae precio ni la marca de cotización. */
export type VersionView = Omit<VersionContent, 'price'> & {
  price?: number | null;
  quoteOnly?: boolean;
};

export interface ProductView {
  id: string;
  category: ProductCategory;
  material: string | null;
  aestheticLevel: number | null;
  hasPhoto: boolean;
  /** Los tres públicos siempre; nulo = el producto no tiene versión para ese público. */
  versions: Record<Audience, VersionView | null>;
}

function toVersionView(
  audience: Audience,
  version: VersionContent | undefined,
): VersionView | null {
  if (!version) return null;
  const { price, ...content } = version;
  return audience === 'PUBLIC'
    ? content
    : { ...content, price, quoteOnly: isQuoteOnly(audience, price) };
}

const toView = (product: ProductRecord): ProductView => ({
  id: product.id,
  category: product.category,
  material: product.material,
  aestheticLevel: product.aestheticLevel,
  hasPhoto: product.photo !== null,
  versions: {
    DOCTOR: toVersionView('DOCTOR', product.versions.DOCTOR),
    DENTAL_TECHNICIAN: toVersionView(
      'DENTAL_TECHNICIAN',
      product.versions.DENTAL_TECHNICIAN,
    ),
    PUBLIC: toVersionView('PUBLIC', product.versions.PUBLIC),
  },
});

/** Nombre para ordenar: el del primer público que lo tenga (doctor, técnico-cliente, público). */
const displayName = ({ versions }: ProductRecord) =>
  AUDIENCES.map((audience) => versions[audience]?.name).find(Boolean) ?? '';

function toVersion(audience: Audience, input: VersionInput): NormalizedVersion {
  const problem = findPriceProblem(audience, input.price);
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
  return normalizeVersion({ ...input, price: input.price ?? null });
}

/** Catálogo de productos que administra Camila: una ficha con una versión (nombre, textos y precio) por público. */
export class ProductsService {
  constructor(
    private readonly products: ProductRepository,
    private readonly storage: FileStorage,
    /** Tamaño máximo de la foto en bytes (configurable por entorno). */
    private readonly maxPhotoBytes: number,
  ) {}

  async list(): Promise<ProductView[]> {
    const order = (p: ProductRecord) => PRODUCT_CATEGORIES.indexOf(p.category);
    return (await this.products.list())
      .sort(
        (a, b) =>
          order(a) - order(b) ||
          displayName(a).localeCompare(displayName(b), 'es'),
      )
      .map(toView);
  }

  async get(id: string): Promise<ProductView> {
    return toView(await this.require(id));
  }

  async create(
    input: ProductData & { versions: Partial<Record<Audience, VersionInput>> },
  ): Promise<ProductView> {
    const versions: Partial<Record<Audience, NormalizedVersion>> = {};
    for (const audience of AUDIENCES) {
      const version = input.versions[audience];
      if (version) versions[audience] = toVersion(audience, version);
    }
    if (Object.keys(versions).length === 0) {
      throw new BusinessRuleViolation(
        'El producto necesita al menos una versión (doctor, técnico o público).',
        'PRODUCT_WITHOUT_VERSIONS',
      );
    }
    const { category, material, aestheticLevel } = input;
    return toView(
      await this.products.create(
        { category, material, aestheticLevel },
        versions,
      ),
    );
  }

  async update(id: string, patch: Partial<ProductData>): Promise<ProductView> {
    await this.require(id);
    return toView(await this.products.update(id, patch));
  }

  async saveVersion(
    id: string,
    audience: Audience,
    input: VersionInput,
  ): Promise<ProductView> {
    await this.require(id);
    const version = toVersion(audience, input);
    return toView(await this.products.saveVersion(id, audience, version));
  }

  async setPhoto(id: string, bytes: Buffer): Promise<void> {
    const previous = (await this.require(id)).photo;
    const problem = findPhotoProblem(bytes, this.maxPhotoBytes);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);

    const photo = { key: randomUUID(), mimeType: detectFileType(bytes)! }; // tipo ya validado arriba
    await this.storage.save(photo.key, bytes);
    try {
      await this.products.setPhoto(id, photo);
    } catch (error) {
      await this.storage.remove(photo.key); // no dejar un archivo huérfano si no se pudo registrar
      throw error;
    }
    if (previous) await this.storage.remove(previous.key);
  }

  async photo(id: string): Promise<{ mimeType: string; bytes: Buffer }> {
    const { photo } = await this.require(id);
    const bytes = photo && (await this.storage.read(photo.key));
    if (!photo || !bytes) throw this.withoutPhoto();
    return { mimeType: photo.mimeType, bytes };
  }

  async removePhoto(id: string): Promise<void> {
    const { photo } = await this.require(id);
    if (!photo) throw this.withoutPhoto();
    await this.products.setPhoto(id, null);
    await this.storage.remove(photo.key);
  }

  private async require(id: string): Promise<ProductRecord> {
    const product = await this.products.findById(id);
    if (!product)
      throw new NotFound('El producto no existe.', 'PRODUCT_NOT_FOUND');
    return product;
  }

  private withoutPhoto() {
    return new NotFound('El producto no tiene foto.', 'PHOTO_NOT_FOUND');
  }
}
