import { Module } from '@nestjs/common';
import { PasswordHasher } from '../../common/security/password-hasher.js';
import { UserRepository } from './application/user-repository.js';
import { UsersLookup } from './application/users-lookup.js';
import { TechniciansLookup } from './application/technicians-lookup.js';
import { UserSessions } from './application/user-sessions.js';
import { UsersService } from './application/users.service.js';
import { PrismaUserRepository } from './infrastructure/prisma-user-repository.js';
import { PrismaUserSessions } from './infrastructure/prisma-user-sessions.js';
import { UsersController } from './users.controller.js';

/** Módulo Users. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  controllers: [UsersController],
  providers: [
    { provide: UserRepository, useClass: PrismaUserRepository },
    // Otros módulos (auth) solo ven la parte de lectura.
    { provide: UsersLookup, useExisting: UserRepository },
    { provide: TechniciansLookup, useExisting: UserRepository },
    { provide: UserSessions, useClass: PrismaUserSessions },
    {
      provide: UsersService,
      inject: [UserRepository, PasswordHasher],
      useFactory: (users: UserRepository, hasher: PasswordHasher) =>
        new UsersService(users, hasher),
    },
  ],
  exports: [TechniciansLookup, UsersLookup, UserSessions],
})
export class UsersModule {}
