import type { Grid } from '../domain/inventory-import.js';

/** Puerto para leer un Excel: devuelve las celdas de cada hoja. El adaptador real usa una librería; las pruebas, una lista. */
export abstract class SpreadsheetReader {
  abstract read(bytes: Buffer): Promise<Grid[]>;
}
