import { Module } from '@nestjs/common';
import {
  ClientAccountsModule,
  ClientProfiles,
} from '../client-accounts/index.js';
import { ProductShelf, ProductsModule } from '../products/index.js';
import { CatalogService } from './application/catalog.service.js';
import { CatalogController } from './catalog.controller.js';

/** Módulo Catalog: lo que un cliente ve de los productos. No guarda nada: los administra `products`. */
@Module({
  imports: [ClientAccountsModule, ProductsModule],
  controllers: [CatalogController],
  providers: [
    {
      provide: CatalogService,
      inject: [ProductShelf, ClientProfiles],
      useFactory: (products: ProductShelf, profiles: ClientProfiles) =>
        new CatalogService(products, profiles),
    },
  ],
})
export class CatalogModule {}
