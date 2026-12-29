import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorage } from '../../common/storage/file-storage.js';
import { LocalFileStorage } from '../../common/storage/local-file-storage.js';
import type { Env } from '../../config/env.js';
import { OrderListing, OrdersLookup, OrdersModule } from '../orders/index.js';
import { ClientReceiptsService } from './application/client-receipts.service.js';
import { PaymentRepository } from './application/payment-repository.js';
import { PaymentsService } from './application/payments.service.js';
import { ReceiptRepository } from './application/receipt-repository.js';
import { PrismaPaymentRepository } from './infrastructure/prisma-payment-repository.js';
import { PrismaReceiptRepository } from './infrastructure/prisma-receipt-repository.js';
import { PaymentsController } from './payments.controller.js';
import { ReceiptsController } from './receipts.controller.js';

/** Módulo Payments: los abonos. El saldo lo calcula Orders, que conoce el precio. */
@Module({
  imports: [OrdersModule],
  exports: [PaymentsService, ClientReceiptsService],
  controllers: [PaymentsController, ReceiptsController],
  providers: [
    { provide: PaymentRepository, useClass: PrismaPaymentRepository },
    { provide: ReceiptRepository, useClass: PrismaReceiptRepository },
    {
      // Los comprobantes van en su subcarpeta de UPLOADS_DIR (fuera del repo), con claves que genera el servidor.
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalFileStorage(
          join(config.get('UPLOADS_DIR', { infer: true }), 'payment-receipts'),
        ),
    },
    {
      provide: ClientReceiptsService,
      inject: [ReceiptRepository, OrdersLookup, FileStorage, ConfigService],
      useFactory: (
        receipts: ReceiptRepository,
        orders: OrdersLookup,
        storage: FileStorage,
        config: ConfigService<Env, true>,
      ) =>
        new ClientReceiptsService(
          receipts,
          orders,
          storage,
          config.get('MAX_UPLOAD_BYTES', { infer: true }),
        ),
    },
    {
      provide: PaymentsService,
      inject: [
        PaymentRepository,
        ReceiptRepository,
        OrdersLookup,
        OrderListing,
        FileStorage,
        ConfigService,
      ],
      useFactory: (
        payments: PaymentRepository,
        receipts: ReceiptRepository,
        orders: OrdersLookup,
        listing: OrderListing,
        storage: FileStorage,
        config: ConfigService<Env, true>,
      ) =>
        new PaymentsService(
          payments,
          receipts,
          orders,
          listing,
          storage,
          config.get('MAX_UPLOAD_BYTES', { infer: true }),
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
  ],
})
export class PaymentsModule {}
