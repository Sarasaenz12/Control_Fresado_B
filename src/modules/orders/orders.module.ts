import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { OrderRepository } from './application/order-repository.js';
import { OrderSheetReader } from './application/order-sheet-reader.js';
import { OrderSyncService } from './application/order-sync.service.js';
import { UnconfiguredOrderSheetReader } from './application/unconfigured-order-sheet-reader.js';
import { GoogleSheetsReader } from './infrastructure/google-sheets-reader.js';
import { OrdersService } from './application/orders.service.js';
import { PrismaOrderRepository } from './infrastructure/prisma-order-repository.js';
import { OrdersController } from './orders.controller.js';

/** Módulo Orders. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  controllers: [OrdersController],
  providers: [
    { provide: OrderRepository, useClass: PrismaOrderRepository },
    {
      provide: OrderSheetReader,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const sheetId = config.get('GOOGLE_SHEET_ID', { infer: true });
        const clientEmail = config.get('GOOGLE_SERVICE_ACCOUNT_EMAIL', {
          infer: true,
        });
        const privateKey = config.get('GOOGLE_PRIVATE_KEY', { infer: true });
        // Sin las tres credenciales no se intenta hablar con Google: la sincronización avisa qué falta.
        return sheetId && clientEmail && privateKey
          ? new GoogleSheetsReader({
              sheetId,
              clientEmail,
              privateKey,
              tab: config.get('ORDERS_SHEET_TAB', { infer: true }),
            })
          : new UnconfiguredOrderSheetReader();
      },
    },
    {
      provide: OrderSyncService,
      inject: [OrderSheetReader, OrderRepository, ConfigService],
      useFactory: (
        reader: OrderSheetReader,
        orders: OrderRepository,
        config: ConfigService<Env, true>,
      ) =>
        new OrderSyncService(
          reader,
          orders,
          config.get('LAB_TIMEZONE', { infer: true }),
          config.get('ORDERS_SYNC_FROM', { infer: true }) ?? null,
        ),
    },
    {
      provide: OrdersService,
      inject: [OrderRepository, ConfigService],
      useFactory: (orders: OrderRepository, config: ConfigService<Env, true>) =>
        new OrdersService(orders, () => new Date(), config.get('LAB_TIMEZONE')),
    },
  ],
})
export class OrdersModule {}
