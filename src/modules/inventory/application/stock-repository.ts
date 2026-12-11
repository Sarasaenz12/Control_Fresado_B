export interface StockCount {
  available: number;
  inUse: number;
  retired: number;
}

/** Puerto de lectura de existencias: discos contados por referencia y estado (los eliminados no cuentan). */
export abstract class StockRepository {
  abstract countByReference(): Promise<Map<string, StockCount>>;
}
