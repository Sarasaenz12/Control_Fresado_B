import type { ClientType } from '../../clients/index.js';
import type { ProductView } from '../../products/index.js';

type Offer = NonNullable<ProductView['versions'][ClientType]>;

/** Un producto como lo ve quien no ha entrado. */
export type CatalogItem = Omit<ProductView, 'versions'> &
  Pick<Offer, 'name' | 'description' | 'note' | 'facts'>;

/** Con el precio de la lista de quien entró; `quoteOnly` = «A cotizar». */
export type PricedCatalogItem = CatalogItem &
  Pick<Offer, 'price' | 'quoteOnly'>;

const offerFor = ({ versions }: ProductView, type: ClientType) =>
  versions[type]?.active ? versions[type] : null;

function toItem(product: ProductView, offer: Offer): CatalogItem {
  const { versions: _, ...sheet } = product;
  const { name, description, note, facts } = offer;
  return { ...sheet, name, description, note, facts };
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

/**
 * Lo que ve quien no ha entrado: los textos de doctor y, si no hay, los de técnico. No los de la versión pública, que
 * les habla a los pacientes y va en su propio catálogo.
 */
export function unpricedItem(product: ProductView): CatalogItem | null {
  const offer =
    offerFor(product, 'DOCTOR') ?? offerFor(product, 'DENTAL_TECHNICIAN');
  return offer && toItem(product, offer);
}
