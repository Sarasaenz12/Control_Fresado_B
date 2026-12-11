import { Module } from '@nestjs/common';
import { UsersLookup } from './application/users-lookup.js';
import { PrismaUsersLookup } from './infrastructure/prisma-users-lookup.js';

/** Módulo Users. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  providers: [{ provide: UsersLookup, useClass: PrismaUsersLookup }],
  exports: [UsersLookup],
})
export class UsersModule {}
