import { Module } from '@nestjs/common';
import { CatalogRepository } from './application/catalog-repository.js';
import { CatalogsService } from './application/catalogs.service.js';
import { PrismaCatalogRepository } from './infrastructure/prisma-catalog-repository.js';
import { CatalogsController } from './inventory.controller.js';

/** Módulo Inventory. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  controllers: [CatalogsController],
  providers: [
    { provide: CatalogRepository, useClass: PrismaCatalogRepository },
    {
      provide: CatalogsService,
      inject: [CatalogRepository],
      useFactory: (repo: CatalogRepository) => new CatalogsService(repo),
    },
  ],
})
export class InventoryModule {}
