import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DiscRepository } from './application/disc-repository.js';
import { DiscsService } from './application/discs.service.js';
import { UsersModule } from '../users/index.js';
import { UserDirectory } from './application/user-directory.js';
import { UsersDirectory } from './infrastructure/users-directory.js';
import { DiscsLookup } from './application/discs-lookup.js';
import { PrismaDiscsLookup } from './infrastructure/prisma-discs-lookup.js';
import { DiscsController } from './discs.controller.js';
import { PrismaDiscRepository } from './infrastructure/prisma-disc-repository.js';

/** Módulo Discs. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [UsersModule],
  controllers: [DiscsController],
  exports: [DiscsLookup],
  providers: [
    { provide: DiscRepository, useClass: PrismaDiscRepository },
    { provide: UserDirectory, useClass: UsersDirectory },
    { provide: DiscsLookup, useClass: PrismaDiscsLookup },
    {
      provide: DiscsService,
      inject: [DiscRepository, UserDirectory, ConfigService],
      useFactory: (
        discs: DiscRepository,
        users: UserDirectory,
        config: ConfigService<Env, true>,
      ) =>
        new DiscsService(
          discs,
          users,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
  ],
})
export class DiscsModule {}
