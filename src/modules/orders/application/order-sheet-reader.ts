/**
 * Puerto de lectura de la pestaña de órdenes del Sheet. Devuelve la tabla tal cual (primera fila = encabezados).
 * El adaptador real habla con Google; las pruebas usan uno en memoria.
 */
export abstract class OrderSheetReader {
  /** Lanza `UpstreamUnavailable` si Google no responde: reintentar después no duplica nada. */
  abstract read(): Promise<string[][]>;
}
