import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorage } from '../../common/storage/file-storage.js';
import { LocalFileStorage } from '../../common/storage/local-file-storage.js';
import type { Env } from '../../config/env.js';
import { PriceList } from './application/price-list.js';
import { ProductRepository } from './application/product-repository.js';
import { ProductShelf } from './application/product-shelf.js';
import { ProductsService } from './application/products.service.js';
import { PrismaProductRepository } from './infrastructure/prisma-product-repository.js';
import { ProductsController } from './products.controller.js';

/** Módulo Products: catálogo de productos y precios. Su API pública es lo que exporta `index.ts`. */
@Module({
  controllers: [ProductsController],
  exports: [PriceList, ProductShelf],
  providers: [
    { provide: ProductRepository, useClass: PrismaProductRepository },
    { provide: PriceList, useExisting: ProductRepository },
    { provide: ProductShelf, useExisting: ProductsService },
    {
      // Las fotos van en su propia subcarpeta de UPLOADS_DIR, con claves UUID que genera el servidor.
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalFileStorage(
          join(config.get('UPLOADS_DIR', { infer: true }), 'product-photos'),
        ),
    },
    {
      provide: ProductsService,
      inject: [ProductRepository, FileStorage, ConfigService],
      useFactory: (
        products: ProductRepository,
        storage: FileStorage,
        config: ConfigService<Env, true>,
      ) =>
        new ProductsService(products, storage, config.get('MAX_UPLOAD_BYTES')),
    },
  ],
})
export class ProductsModule {}
