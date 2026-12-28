import { NotFound } from '../../../common/errors/domain-error.js';
import type { ClientProfiles } from '../../client-accounts/index.js';
import type { ProductShelf } from '../../products/index.js';
import {
  pricedItem,
  unpricedItem,
  type CatalogItem,
  type PricedCatalogItem,
} from '../domain/catalog-item.js';

/** Los productos como los ve un cliente. Quién es (y por tanto su lista de precios) lo dice su cuenta, no la petición. */
export class CatalogService {
  constructor(
    private readonly products: ProductShelf,
    private readonly profiles: Pick<ClientProfiles, 'byId'>,
  ) {}

  async forVisitor(): Promise<CatalogItem[]> {
    return (await this.products.list())
      .map(unpricedItem)
      .filter((item) => item !== null);
  }

  async forClient(accountId: string): Promise<PricedCatalogItem[]> {
    const { type } = await this.profiles.byId(accountId);
    return (await this.products.list())
      .map((product) => pricedItem(product, type))
      .filter((item) => item !== null);
  }

  /** La foto no dice precios, pero la de un producto apagado tampoco se muestra. */
  async photo(id: string) {
    if (!unpricedItem(await this.products.get(id)))
      throw new NotFound('El producto no tiene foto.', 'PHOTO_NOT_FOUND');
    return this.products.photo(id);
  }
}
