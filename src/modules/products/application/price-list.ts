import type { Audience } from '../domain/product.js';

/** API pública de precios para otros módulos (órdenes). Quien la usa no toca el catálogo. */
export abstract class PriceList {
  /** Precio de hoy de un producto encendido, por su nombre; null = a cotizar (sin precio fijo o fuera del catálogo). */
  abstract priceOf(
    audience: Exclude<Audience, 'PUBLIC'>,
    productName: string,
  ): Promise<number | null>;
}
