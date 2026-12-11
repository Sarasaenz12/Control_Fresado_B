import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { OrderRepository } from './application/order-repository.js';
import { OrdersService } from './application/orders.service.js';
import { PrismaOrderRepository } from './infrastructure/prisma-order-repository.js';
import { OrdersController } from './orders.controller.js';

/** Módulo Orders. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  controllers: [OrdersController],
  providers: [
    { provide: OrderRepository, useClass: PrismaOrderRepository },
    {
      provide: OrdersService,
      inject: [OrderRepository, ConfigService],
      useFactory: (orders: OrderRepository, config: ConfigService<Env, true>) =>
        new OrdersService(orders, () => new Date(), config.get('LAB_TIMEZONE')),
    },
  ],
})
export class OrdersModule {}
