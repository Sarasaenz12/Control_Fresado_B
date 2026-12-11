import bcrypt from 'bcryptjs';

/** Puerto para el hash de contraseñas: el resto del código no sabe qué algoritmo se usa. */
export abstract class PasswordHasher {
  abstract hash(plain: string): Promise<string>;
  abstract verify(plain: string, hash: string): Promise<boolean>;
}

export class BcryptPasswordHasher extends PasswordHasher {
  constructor(private readonly cost = 12) {
    super();
  }

  hash(plain: string) {
    return bcrypt.hash(plain, this.cost);
  }

  verify(plain: string, hash: string) {
    return bcrypt.compare(plain, hash);
  }
}
