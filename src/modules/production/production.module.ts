import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { UsersModule } from '../users/index.js';
import { UsersDirectory } from './infrastructure/users-directory.js';
import { OrdersModule } from '../orders/index.js';
import { ProductionLookup } from './application/production-lookup.js';
import { ProductionService } from './application/production.service.js';
import {
  OrderDirectory,
  ProductionRepository,
  UserDirectory,
} from './application/ports.js';
import { OrdersDirectory } from './infrastructure/orders-directory.js';
import { PrismaProductionRepository } from './infrastructure/prisma-production-repository.js';
import { ProductionController } from './production.controller.js';

/** Módulo Production. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [OrdersModule, UsersModule],
  controllers: [ProductionController],
  exports: [ProductionLookup],
  providers: [
    { provide: ProductionRepository, useClass: PrismaProductionRepository },
    { provide: ProductionLookup, useExisting: ProductionRepository },
    { provide: OrderDirectory, useClass: OrdersDirectory },
    { provide: UserDirectory, useClass: UsersDirectory },
    {
      provide: ProductionService,
      inject: [
        ProductionRepository,
        OrderDirectory,
        UserDirectory,
        ConfigService,
      ],
      useFactory: (
        production: ProductionRepository,
        orders: OrderDirectory,
        users: UserDirectory,
        config: ConfigService<Env, true>,
      ) =>
        new ProductionService(
          production,
          orders,
          users,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
  ],
})
export class ProductionModule {}
