import { BcryptPasswordHasher } from './password-hasher.js';

describe('BcryptPasswordHasher', () => {
  // Costo mínimo para que las pruebas sean rápidas; en producción se usa 12.
  const hasher = new BcryptPasswordHasher(4);

  it('never stores the password in clear and verifies the right one', async () => {
    const hash = await hasher.hash('correct horse');
    expect(hash).not.toContain('correct horse');
    await expect(hasher.verify('correct horse', hash)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hasher.hash('correct horse');
    await expect(hasher.verify('wrong', hash)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hasher.hash('same')).not.toBe(await hasher.hash('same'));
  });
});
