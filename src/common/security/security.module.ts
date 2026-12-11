import { Global, Module } from '@nestjs/common';
import { BcryptPasswordHasher, PasswordHasher } from './password-hasher.js';

/** Disponible en toda la app (auth y users lo necesitan). */
@Global()
@Module({
  providers: [
    { provide: PasswordHasher, useValue: new BcryptPasswordHasher() },
  ],
  exports: [PasswordHasher],
})
export class SecurityModule {}
