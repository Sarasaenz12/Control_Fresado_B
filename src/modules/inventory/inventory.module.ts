import { Module } from '@nestjs/common';
import { CatalogRepository } from './application/catalog-repository.js';
import { CatalogsService } from './application/catalogs.service.js';
import { IntakeRepository } from './application/intake-repository.js';
import { IntakesService } from './application/intakes.service.js';
import { PrismaIntakeRepository } from './infrastructure/prisma-intake-repository.js';
import { IntakesController } from './intakes.controller.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { FileStorage } from '../../common/storage/file-storage.js';
import { IntakeAttachmentsService } from './application/intake-attachments.service.js';
import { LocalFileStorage } from '../../common/storage/local-file-storage.js';
import { IntakeAttachmentsController } from './intake-attachments.controller.js';
import { InventoryImportService } from './application/inventory-import.service.js';
import { SpreadsheetReader } from './application/spreadsheet-reader.js';
import { ExcelSpreadsheetReader } from './infrastructure/excel-spreadsheet-reader.js';
import { InventoryImportController } from './inventory-import.controller.js';
import { StockRepository } from './application/stock-repository.js';
import { StockService } from './application/stock.service.js';
import { PrismaStockRepository } from './infrastructure/prisma-stock-repository.js';
import { InventoryLookup } from './application/inventory-lookup.js';
import { InventoryLookupService } from './application/inventory-lookup.service.js';
import { StockController } from './stock.controller.js';
import { ReferenceRepository } from './application/reference-repository.js';
import { ReferencesService } from './application/references.service.js';
import { PrismaReferenceRepository } from './infrastructure/prisma-reference-repository.js';
import { PrismaCatalogRepository } from './infrastructure/prisma-catalog-repository.js';
import { CatalogsController } from './inventory.controller.js';
import { ReferencesController } from './references.controller.js';

/** Módulo Inventory. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  exports: [InventoryLookup],
  controllers: [
    CatalogsController,
    ReferencesController,
    IntakesController,
    IntakeAttachmentsController,
    StockController,
    InventoryImportController,
  ],
  providers: [
    { provide: CatalogRepository, useClass: PrismaCatalogRepository },
    { provide: ReferenceRepository, useClass: PrismaReferenceRepository },
    {
      provide: ReferencesService,
      inject: [ReferenceRepository, CatalogRepository],
      useFactory: (refs: ReferenceRepository, catalogs: CatalogRepository) =>
        new ReferencesService(refs, catalogs),
    },
    {
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalFileStorage(config.get('UPLOADS_DIR')),
    },
    {
      provide: IntakeAttachmentsService,
      inject: [IntakeRepository, FileStorage, ConfigService],
      useFactory: (
        intakes: IntakeRepository,
        storage: FileStorage,
        config: ConfigService<Env, true>,
      ) =>
        new IntakeAttachmentsService(
          intakes,
          storage,
          config.get('MAX_UPLOAD_BYTES'),
        ),
    },
    { provide: SpreadsheetReader, useClass: ExcelSpreadsheetReader },
    {
      provide: InventoryImportService,
      inject: [
        SpreadsheetReader,
        CatalogRepository,
        ReferenceRepository,
        ReferencesService,
        IntakeRepository,
        IntakesService,
        ConfigService,
      ],
      useFactory: (
        sheets: SpreadsheetReader,
        catalogRepo: CatalogRepository,
        referenceRepo: ReferenceRepository,
        references: ReferencesService,
        intakeRepo: IntakeRepository,
        intakes: IntakesService,
        config: ConfigService<Env, true>,
      ) =>
        new InventoryImportService(
          sheets,
          catalogRepo,
          referenceRepo,
          references,
          intakeRepo,
          intakes,
          config.get('MAX_IMPORT_BYTES'),
        ),
    },
    { provide: StockRepository, useClass: PrismaStockRepository },
    {
      provide: StockService,
      inject: [ReferenceRepository, StockRepository, CatalogRepository],
      useFactory: (
        refs: ReferenceRepository,
        stock: StockRepository,
        catalogs: CatalogRepository,
      ) => new StockService(refs, stock, catalogs),
    },
    {
      provide: InventoryLookup,
      inject: [
        StockService,
        ReferenceRepository,
        IntakeRepository,
        CatalogRepository,
      ],
      useFactory: (
        stock: StockService,
        refs: ReferenceRepository,
        intakes: IntakeRepository,
        catalogs: CatalogRepository,
      ) => new InventoryLookupService(stock, refs, intakes, catalogs),
    },
    { provide: IntakeRepository, useClass: PrismaIntakeRepository },
    {
      provide: IntakesService,
      inject: [
        IntakeRepository,
        ReferenceRepository,
        CatalogRepository,
        CatalogsService,
      ],
      useFactory: (
        intakes: IntakeRepository,
        references: ReferenceRepository,
        catalogRepo: CatalogRepository,
        catalogs: CatalogsService,
      ) => new IntakesService(intakes, references, catalogRepo, catalogs),
    },
    {
      provide: CatalogsService,
      inject: [CatalogRepository],
      useFactory: (repo: CatalogRepository) => new CatalogsService(repo),
    },
  ],
})
export class InventoryModule {}
