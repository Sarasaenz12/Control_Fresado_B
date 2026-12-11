/**
 * Puerto de almacenamiento de archivos. Hoy es disco local; mañana puede ser S3 sin tocar el servicio.
 * Las claves las genera el servidor: el adaptador nunca recibe nombres que mande el cliente.
 */
export abstract class FileStorage {
  abstract save(key: string, bytes: Buffer): Promise<void>;
  /** null si no existe. */
  abstract read(key: string): Promise<Buffer | null>;
  abstract remove(key: string): Promise<void>;
}
