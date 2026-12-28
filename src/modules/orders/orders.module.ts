import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { join } from 'node:path';
import { ClientsLookup, ClientsModule } from '../clients/index.js';
import { PriceList, ProductsModule } from '../products/index.js';
import { TechniciansLookup, UsersModule } from '../users/index.js';
import { FileStorage } from '../../common/storage/file-storage.js';
import { LocalFileStorage } from '../../common/storage/local-file-storage.js';
import { OrderDocumentRepository } from './application/order-document-repository.js';
import { PdfTextExtractor } from './application/pdf-text-extractor.js';
import { UnpdfTextExtractor } from './infrastructure/unpdf-text-extractor.js';
import { OrderDocumentsService } from './application/order-documents.service.js';
import { PrismaOrderDocumentRepository } from './infrastructure/prisma-order-document-repository.js';
import { OrderDocumentsController } from './order-documents.controller.js';
import { OrderRepository } from './application/order-repository.js';
import { OrderRequestRepository } from './application/order-request-repository.js';
import { OrderRequestLookup } from './application/order-request-lookup.js';
import { OrderRequestService } from './application/order-request.service.js';
import { PrismaOrderRequestRepository } from './infrastructure/prisma-order-request-repository.js';
import { OrderRequestController } from './order-request.controller.js';
import { OrderSheetReader } from './application/order-sheet-reader.js';
import { OrderSyncService } from './application/order-sync.service.js';
import { UnconfiguredOrderSheetReader } from './application/unconfigured-order-sheet-reader.js';
import { GoogleSheetsReader } from './infrastructure/google-sheets-reader.js';
import { OrdersLookup } from './application/orders-lookup.js';
import { OrderIntake } from './application/order-intake.js';
import { OrderIntakeService } from './application/order-intake.service.js';
import { OrderEditing } from './application/order-editing.js';
import { OrderQuotes } from './application/order-quotes.js';
import { OrderQuotesService } from './application/order-quotes.service.js';
import { OrderListing } from './application/order-listing.js';
import { OrderAssignment } from './application/order-assignment.js';
import { OrderCancellation } from './application/order-cancellation.js';
import { OrdersService } from './application/orders.service.js';
import { PrismaOrderRepository } from './infrastructure/prisma-order-repository.js';
import { OrdersController } from './orders.controller.js';

/** Módulo Orders. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [ClientsModule, ProductsModule, UsersModule],
  controllers: [
    OrdersController,
    OrderDocumentsController,
    OrderRequestController,
  ],
  exports: [
    OrdersLookup,
    OrderCancellation,
    OrderAssignment,
    OrderEditing,
    OrderListing,
    OrderQuotes,
    OrderIntake,
    OrderRequestLookup,
  ],
  providers: [
    { provide: OrderRepository, useClass: PrismaOrderRepository },
    { provide: OrdersLookup, useExisting: OrderRepository },
    { provide: OrderCancellation, useExisting: OrdersService },
    { provide: OrderAssignment, useExisting: OrdersService },
    { provide: OrderEditing, useExisting: OrdersService },
    { provide: OrderListing, useExisting: OrdersService },
    {
      provide: OrderQuotes,
      inject: [OrderRepository, ConfigService],
      useFactory: (orders: OrderRepository, config: ConfigService<Env, true>) =>
        new OrderQuotesService(orders, config.get('LAB_TIMEZONE')),
    },
    {
      provide: OrderDocumentRepository,
      useClass: PrismaOrderDocumentRepository,
    },
    {
      // Los PDF van en una subcarpeta de UPLOADS_DIR (fuera del repo), con claves UUID que genera el servidor.
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalFileStorage(
          join(config.get('UPLOADS_DIR', { infer: true }), 'order-documents'),
        ),
    },
    {
      provide: OrderIntake,
      inject: [
        OrderRepository,
        OrderRequestService,
        TechniciansLookup,
        ConfigService,
      ],
      useFactory: (
        orders: OrderRepository,
        requests: OrderRequestService,
        technicians: TechniciansLookup,
        config: ConfigService<Env, true>,
      ) =>
        new OrderIntakeService(
          orders,
          requests,
          technicians,
          config.get('LAB_TIMEZONE'),
        ),
    },
    { provide: OrderRequestRepository, useClass: PrismaOrderRequestRepository },
    { provide: OrderRequestLookup, useExisting: OrderRequestRepository },
    {
      provide: OrderRequestService,
      inject: [OrderRequestRepository, OrderRepository, ConfigService],
      useFactory: (
        requests: OrderRequestRepository,
        orders: OrderRepository,
        config: ConfigService<Env, true>,
      ) =>
        new OrderRequestService(
          requests,
          orders,
          // Aparte de los PDF: son archivos grandes y de pacientes.
          new LocalFileStorage(
            join(config.get('UPLOADS_DIR', { infer: true }), 'order-files'),
          ),
          config.get('MAX_ORDER_FILE_BYTES', { infer: true }),
        ),
    },
    { provide: PdfTextExtractor, useClass: UnpdfTextExtractor },
    {
      provide: OrderDocumentsService,
      inject: [
        OrderDocumentRepository,
        OrderRepository,
        FileStorage,
        PdfTextExtractor,
        ConfigService,
      ],
      useFactory: (
        docs: OrderDocumentRepository,
        orders: OrderRepository,
        storage: FileStorage,
        extractor: PdfTextExtractor,
        config: ConfigService<Env, true>,
      ) =>
        new OrderDocumentsService(
          docs,
          orders,
          storage,
          extractor,
          config.get('MAX_UPLOAD_BYTES', { infer: true }),
        ),
    },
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
      inject: [
        OrderSheetReader,
        OrderRepository,
        OrderRequestRepository,
        ClientsLookup,
        TechniciansLookup,
        ConfigService,
      ],
      useFactory: (
        reader: OrderSheetReader,
        orders: OrderRepository,
        requests: OrderRequestRepository,
        clients: ClientsLookup,
        technicians: TechniciansLookup,
        config: ConfigService<Env, true>,
      ) =>
        new OrderSyncService(
          reader,
          orders,
          requests,
          clients,
          technicians,
          config.get('LAB_TIMEZONE', { infer: true }),
          config.get('ORDERS_SYNC_FROM', { infer: true }) ?? null,
        ),
    },
    {
      provide: OrdersService,
      inject: [
        OrderRepository,
        ClientsLookup,
        TechniciansLookup,
        PriceList,
        ConfigService,
      ],
      useFactory: (
        orders: OrderRepository,
        clients: ClientsLookup,
        technicians: TechniciansLookup,
        prices: PriceList,
        config: ConfigService<Env, true>,
      ) =>
        new OrdersService(
          orders,
          clients,
          technicians,
          prices,
          () => new Date(),
          config.get('LAB_TIMEZONE'),
        ),
    },
  ],
})
export class OrdersModule {}
