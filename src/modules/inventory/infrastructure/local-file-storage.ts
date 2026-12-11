import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FileStorage } from '../application/file-storage.js';

/** Claves que genera el servidor (UUID): cualquier otra cosa se rechaza para no salirse de la carpeta. */
const SAFE_KEY = /^[0-9a-f-]{36}$/;

/** Almacenamiento en una carpeta del disco local. Para S3 se escribe otro adaptador con el mismo puerto. */
export class LocalFileStorage extends FileStorage {
  constructor(private readonly directory: string) {
    super();
  }

  async save(key: string, bytes: Buffer) {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.pathOf(key), bytes);
  }

  async read(key: string) {
    try {
      return await readFile(this.pathOf(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(key: string) {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string) {
    if (!SAFE_KEY.test(key)) throw new Error('Clave de archivo inválida.');
    return join(this.directory, key);
  }
}
