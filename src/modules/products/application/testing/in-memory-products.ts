import { randomUUID } from 'node:crypto';
import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  AUDIENCES,
  type Audience,
  type NormalizedVersion,
  type PhotoMeta,
} from '../../domain/product.js';
import {
  ProductRepository,
  type ProductData,
  type ProductRecord,
} from '../product-repository.js';

/** Catálogo en memoria para las pruebas, con la misma regla de nombre único por público que la base. */
export class InMemoryProducts extends ProductRepository {
  readonly rows = new Map<string, ProductRecord>();
  private readonly keys = new Map<string, string>();

  list() {
    return Promise.resolve([...this.rows.values()]);
  }

  findById(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  async create(
    data: ProductData,
    versions: Partial<Record<Audience, NormalizedVersion>>,
  ) {
    const id = randomUUID();
    for (const audience of AUDIENCES)
      this.ensureFree(id, audience, versions[audience]);
    this.rows.set(id, { id, ...data, photo: null, versions: {} });
    for (const audience of AUDIENCES) {
      const version = versions[audience];
      if (version) await this.saveVersion(id, audience, version);
    }
    return this.rows.get(id)!;
  }

  update(id: string, patch: Partial<ProductData>) {
    return Promise.resolve(Object.assign(this.rows.get(id)!, patch));
  }

  // oxlint-disable-next-line require-await -- async para que el choque de nombre llegue como promesa rechazada
  async saveVersion(
    id: string,
    audience: Audience,
    version: NormalizedVersion,
  ) {
    this.ensureFree(id, audience, version);
    const { key, ...content } = version;
    this.keys.set(`${audience}:${key}`, id);
    const row = this.rows.get(id)!;
    row.versions[audience] = content;
    return row;
  }

  setPhoto(id: string, photo: PhotoMeta | null) {
    this.rows.get(id)!.photo = photo;
    return Promise.resolve();
  }

  private ensureFree(
    id: string,
    audience: Audience,
    version?: NormalizedVersion,
  ) {
    const owner = version && this.keys.get(`${audience}:${version.key}`);
    if (owner && owner !== id)
      throw new Conflict('Nombre repetido', 'PRODUCT_NAME_EXISTS');
  }
}
