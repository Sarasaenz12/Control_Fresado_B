export interface StockCount {
  available: number;
  inUse: number;
  retired: number;
}

/** Puerto de existencias: discos contados por referencia y estado (los eliminados no cuentan), y el mínimo general. */
export abstract class StockRepository {
  abstract countByReference(): Promise<Map<string, StockCount>>;

  /** Mínimo general; nulo si no se ha definido. */
  abstract getGeneralMinStock(): Promise<number | null>;
  /** Lo cambia (nulo lo quita) y deja su rastro en la misma transacción. */
  abstract setGeneralMinStock(minStock: number | null): Promise<void>;
}
