import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/index.js';
import { ProductionService } from './application/production.service.js';
import { OrderDirectory, ProductionRepository } from './application/ports.js';
import { OrdersDirectory } from './infrastructure/orders-directory.js';
import { PrismaProductionRepository } from './infrastructure/prisma-production-repository.js';
import { ProductionController } from './production.controller.js';

/** Módulo Production. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [OrdersModule],
  controllers: [ProductionController],
  providers: [
    { provide: ProductionRepository, useClass: PrismaProductionRepository },
    { provide: OrderDirectory, useClass: OrdersDirectory },
    {
      provide: ProductionService,
      inject: [ProductionRepository, OrderDirectory],
      useFactory: (production: ProductionRepository, orders: OrderDirectory) =>
        new ProductionService(production, orders),
    },
  ],
})
export class ProductionModule {}
