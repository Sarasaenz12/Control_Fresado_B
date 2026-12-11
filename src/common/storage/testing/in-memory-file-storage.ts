import { FileStorage } from '../file-storage.js';

/** Almacenamiento en memoria para las pruebas. */
export class InMemoryFileStorage extends FileStorage {
  readonly files = new Map<string, Buffer>();
  save(key: string, bytes: Buffer) {
    this.files.set(key, bytes);
    return Promise.resolve();
  }
  read(key: string) {
    return Promise.resolve(this.files.get(key) ?? null);
  }
  remove(key: string) {
    this.files.delete(key);
    return Promise.resolve();
  }
}
