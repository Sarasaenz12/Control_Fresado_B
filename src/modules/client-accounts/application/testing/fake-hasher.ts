import { PasswordHasher } from '../../../../common/security/password-hasher.js';

/** Hash legible: aquí se prueban las reglas, no la criptografía. */
export class FakeHasher extends PasswordHasher {
  hash(plain: string) {
    return Promise.resolve(`hash:${plain}`);
  }
  verify(plain: string, hash: string) {
    return Promise.resolve(hash === `hash:${plain}`);
  }
}
