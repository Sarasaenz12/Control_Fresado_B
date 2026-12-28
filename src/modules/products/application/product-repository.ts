import { productKey } from '../domain/product.js';
import type { PriceList } from './price-list.js';
import type {
  Audience,
  NormalizedVersion,
  PhotoMeta,
  ProductCategory,
  ProductQuestions,
  VersionContent,
} from '../domain/product.js';

export interface ProductRecord {
  id: string;
  category: ProductCategory;
  /** Qué se le pregunta al cliente al pedirlo. */
  questions: ProductQuestions;
  material: string | null;
  /** Estrellas del catálogo, de 1 a 5; nulo = no aplica. */
  aestheticLevel: number | null;
  /** Lugar dentro de su categoría; nulo = al final, por nombre. */
  position: number | null;
  photo: PhotoMeta | null;
  /** Solo los públicos que tienen versión. */
  versions: Partial<Record<Audience, VersionContent>>;
}

export type ProductData = Pick<
  ProductRecord,
  'category' | 'questions' | 'material' | 'aestheticLevel' | 'position'
>;

/**
 * Puerto de persistencia del catálogo de productos. Guardar una versión con un nombre que otro producto ya usa en ese
 * público lanza `Conflict` (`PRODUCT_NAME_EXISTS`): la unicidad la garantiza la base.
 */
export abstract class ProductRepository implements PriceList {
  /** Recorre la lista completa: son decenas de productos. */
  async priceOf(
    audience: Exclude<Audience, 'PUBLIC'>,
    productName: string,
  ): Promise<number | null> {
    const key = productKey(productName);
    const version = (await this.list())
      .map((product) => product.versions[audience])
      .find((v) => v?.active && productKey(v.name) === key);
    return version?.price ?? null;
  }

  abstract list(): Promise<ProductRecord[]>;
  abstract findById(id: string): Promise<ProductRecord | null>;
  abstract create(
    data: ProductData,
    versions: Partial<Record<Audience, NormalizedVersion>>,
  ): Promise<ProductRecord>;
  abstract update(
    id: string,
    patch: Partial<ProductData>,
  ): Promise<ProductRecord>;
  /** Crea o reemplaza la versión de un público; los cambios (y el precio, aparte) quedan en la bitácora. */
  abstract saveVersion(
    id: string,
    audience: Audience,
    version: NormalizedVersion,
  ): Promise<ProductRecord>;
  abstract setPhoto(id: string, photo: PhotoMeta | null): Promise<void>;
}
