import type {
  Audience,
  ProductCategory,
  ProductQuestions,
  VersionContent,
} from '../domain/product.js';

/** Versión que sale por la API. La pública no trae precio ni la marca de cotización. */
export type VersionView = Omit<VersionContent, 'price'> & {
  price?: number | null;
  quoteOnly?: boolean;
};

export interface ProductView {
  id: string;
  category: ProductCategory;
  questions: ProductQuestions;
  material: string | null;
  aestheticLevel: number | null;
  position: number | null;
  hasPhoto: boolean;
  /** Los tres públicos siempre; nulo = el producto no tiene versión para ese público. */
  versions: Record<Audience, VersionView | null>;
}

/** API pública de lectura de productos para otros módulos (el catálogo de los clientes). Trae todo, precios incluidos. */
export abstract class ProductShelf {
  /** Por categoría y nombre, con lo apagado incluido. */
  abstract list(): Promise<ProductView[]>;
  /** Lanza `PRODUCT_NOT_FOUND` si no existe. */
  abstract get(id: string): Promise<ProductView>;
  /** Lanza `PHOTO_NOT_FOUND` si no tiene. */
  abstract photo(id: string): Promise<{ mimeType: string; bytes: Buffer }>;
}
