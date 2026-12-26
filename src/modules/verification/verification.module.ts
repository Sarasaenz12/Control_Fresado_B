import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DiscsModule } from '../discs/index.js';
import { OrdersModule } from '../orders/index.js';
import { DiscDirectory, OrderDirectory } from './application/directories.js';
import { ReprocessRepository } from './application/reprocess-repository.js';
import { ReprocessService } from './application/reprocess.service.js';
import { PrismaReprocessRepository } from './infrastructure/prisma-reprocess-repository.js';
import { VerificationRepository } from './application/verification-repository.js';
import { VerificationService } from './application/verification.service.js';
import { DiscsDirectory } from './infrastructure/discs-directory.js';
import { OrdersDirectory } from './infrastructure/orders-directory.js';
import { PrismaVerificationRepository } from './infrastructure/prisma-verification-repository.js';
import { VerificationLookup } from './application/verification-lookup.js';
import { PrismaVerificationLookup } from './infrastructure/prisma-verification-lookup.js';
import { VerificationController } from './verification.controller.js';
import { VerificationOverviewController } from './verification-overview.controller.js';

/** Módulo Verification. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [OrdersModule, DiscsModule],
  controllers: [VerificationController, VerificationOverviewController],
  exports: [VerificationLookup],
  providers: [
    { provide: VerificationRepository, useClass: PrismaVerificationRepository },
    { provide: ReprocessRepository, useClass: PrismaReprocessRepository },
    { provide: VerificationLookup, useClass: PrismaVerificationLookup },
    { provide: OrderDirectory, useClass: OrdersDirectory },
    { provide: DiscDirectory, useClass: DiscsDirectory },
    {
      provide: VerificationService,
      inject: [
        VerificationRepository,
        ReprocessRepository,
        OrderDirectory,
        DiscDirectory,
        ConfigService,
      ],
      useFactory: (
        verifications: VerificationRepository,
        reprocesses: ReprocessRepository,
        orders: OrderDirectory,
        discs: DiscDirectory,
        config: ConfigService<Env, true>,
      ) =>
        new VerificationService(
          verifications,
          reprocesses,
          orders,
          discs,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
    {
      provide: ReprocessService,
      inject: [
        ReprocessRepository,
        VerificationRepository,
        OrderDirectory,
        DiscDirectory,
      ],
      useFactory: (
        reprocesses: ReprocessRepository,
        verifications: VerificationRepository,
        orders: OrderDirectory,
        discs: DiscDirectory,
      ) => new ReprocessService(reprocesses, verifications, orders, discs),
    },
  ],
})
export class VerificationModule {}
