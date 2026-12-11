import { Module } from '@nestjs/common';
import { DiscRepository } from './application/disc-repository.js';
import { DiscsService } from './application/discs.service.js';
import { DiscsController } from './discs.controller.js';
import { PrismaDiscRepository } from './infrastructure/prisma-disc-repository.js';

/** Módulo Discs. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  controllers: [DiscsController],
  providers: [
    { provide: DiscRepository, useClass: PrismaDiscRepository },
    {
      provide: DiscsService,
      inject: [DiscRepository],
      useFactory: (discs: DiscRepository) => new DiscsService(discs),
    },
  ],
})
export class DiscsModule {}
