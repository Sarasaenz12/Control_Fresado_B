import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorage } from '../../common/storage/file-storage.js';
import { LocalFileStorage } from '../../common/storage/local-file-storage.js';
import type { Env } from '../../config/env.js';
import { ClientsLookup, ClientsModule } from '../clients/index.js';
import { OrdersLookup, OrdersModule } from '../orders/index.js';
import { BillingRepository } from './application/billing-repository.js';
import { LabProfileService } from './application/lab-profile.service.js';
import { PaperRenderer } from './application/paper-renderer.js';
import { PapersService } from './application/papers.service.js';
import { PdfkitPaperRenderer } from './infrastructure/pdfkit-paper-renderer.js';
import { PrismaBillingRepository } from './infrastructure/prisma-billing-repository.js';
import { LabProfileController } from './lab-profile.controller.js';
import { PapersController } from './papers.controller.js';

/** Módulo Billing: factura no fiscal, ticket de precios y orden de trabajo. El precio lo calcula Orders. */
@Module({
  imports: [OrdersModule, ClientsModule],
  exports: [LabProfileService, PapersService],
  controllers: [PapersController, LabProfileController],
  providers: [
    { provide: BillingRepository, useClass: PrismaBillingRepository },
    { provide: PaperRenderer, useClass: PdfkitPaperRenderer },
    {
      // Facturas y logo van en su subcarpeta de UPLOADS_DIR (fuera del repo), con claves que genera el servidor.
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalFileStorage(
          join(config.get('UPLOADS_DIR', { infer: true }), 'invoices'),
        ),
    },
    {
      provide: LabProfileService,
      inject: [BillingRepository, FileStorage, PaperRenderer, ConfigService],
      useFactory: (
        repository: BillingRepository,
        storage: FileStorage,
        renderer: PaperRenderer,
        config: ConfigService<Env, true>,
      ) =>
        new LabProfileService(
          repository,
          storage,
          renderer,
          config.get('MAX_UPLOAD_BYTES', { infer: true }),
        ),
    },
    {
      provide: PapersService,
      inject: [
        BillingRepository,
        OrdersLookup,
        ClientsLookup,
        LabProfileService,
        FileStorage,
        PaperRenderer,
        ConfigService,
      ],
      useFactory: (
        repository: BillingRepository,
        orders: OrdersLookup,
        clients: ClientsLookup,
        lab: LabProfileService,
        storage: FileStorage,
        renderer: PaperRenderer,
        config: ConfigService<Env, true>,
      ) =>
        new PapersService(
          repository,
          orders,
          clients,
          lab,
          storage,
          renderer,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
  ],
})
export class BillingModule {}
