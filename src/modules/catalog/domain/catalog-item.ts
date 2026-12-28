import type { ClientType } from '../../clients/index.js';
import type { ProductView } from '../../products/index.js';

type Offer = NonNullable<
  ProductView['versions'][keyof ProductView['versions']]
>;

/** Un producto como lo ve quien no ha entrado. */
export type CatalogItem = Omit<ProductView, 'versions' | 'position'> &
  Pick<Offer, 'name' | 'summary' | 'description' | 'note' | 'facts'>;

/** Con el precio de la lista de quien entró; `quoteOnly` = «A cotizar». */
export type PricedCatalogItem = CatalogItem &
  Pick<Offer, 'price' | 'quoteOnly'>;

const offerFor = (
  { versions }: ProductView,
  audience: keyof ProductView['versions'],
) => (versions[audience]?.active ? versions[audience] : null);

function toItem(product: ProductView, offer: Offer): CatalogItem {
  const { versions: _, position: __, ...sheet } = product;
  const { name, summary, description, note, facts } = offer;
  return { ...sheet, name, summary, description, note, facts };
}

/** Lo que ve un cliente que entró; nulo si no se le ofrece. */
export function pricedItem(
  product: ProductView,
  type: ClientType,
): PricedCatalogItem | null {
  const offer = offerFor(product, type);
  if (!offer) return null;
  const { price, quoteOnly } = offer;
  return { ...toItem(product, offer), price, quoteOnly };
}

/** Lo que ve quien no ha entrado y lo que un doctor les muestra a sus pacientes: la versión pública. */
export function unpricedItem(product: ProductView): CatalogItem | null {
  const offer = offerFor(product, 'PUBLIC');
  return offer && toItem(product, offer);
}

/** ¿Alguien ve este producto en el catálogo? */
export const isOffered = ({ versions }: ProductView) =>
  Object.values(versions).some((version) => version?.active);

/** El orden de los catálogos de VANTIA: carillas primero. Los servicios van juntos, sin separar sus tres categorías. */
const CATEGORY_RANK: Record<ProductView['category'], number> = {
  VENEER: 1,
  CROWN: 2,
  INLAY: 3,
  PROVISIONAL: 4,
  TITANIUM: 5,
  DIAGNOSTIC: 5,
  SERVICE: 5,
};

/** Por categoría y por su lugar en ella; los que no tienen lugar conservan el orden en que venían, al final. */
export function inCatalogOrder(products: ProductView[]): ProductView[] {
  const rank = (p: ProductView) => CATEGORY_RANK[p.category];
  const place = (p: ProductView) => p.position ?? Number.MAX_SAFE_INTEGER;
  return products.toSorted((a, b) => rank(a) - rank(b) || place(a) - place(b));
}
