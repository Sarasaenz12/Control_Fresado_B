import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalFileStorage } from './local-file-storage.js';

describe('LocalFileStorage', () => {
  let dir: string;
  let storage: LocalFileStorage;
  const key = randomUUID(); // clave de prueba generada, no un secreto

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'vantia-'));
    storage = new LocalFileStorage(join(dir, 'nested'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('saves, reads and removes a file, creating the folder if needed', async () => {
    await storage.save(key, Buffer.from('hola'));
    expect((await storage.read(key))?.toString()).toBe('hola');
    await storage.remove(key);
    expect(await storage.read(key)).toBeNull();
  });

  it('removing a missing file is not an error', async () => {
    await expect(storage.remove(key)).resolves.toBeUndefined();
  });

  it('refuses keys that could leave the folder', async () => {
    await expect(storage.save('../../evil', Buffer.from('x'))).rejects.toThrow(
      'inválida',
    );
    await expect(storage.read('..\\secret')).rejects.toThrow('inválida');
  });
});
