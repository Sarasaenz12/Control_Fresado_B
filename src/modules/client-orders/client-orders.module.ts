import { Module } from '@nestjs/common';
import {
  ClientAccountsModule,
  ClientProfiles,
} from '../client-accounts/index.js';
import { OrderIntake, OrdersLookup, OrdersModule } from '../orders/index.js';
import { ProductShelf, ProductsModule } from '../products/index.js';
import { ClientOrdersService } from './application/client-orders.service.js';
import { ClientOrdersController } from './client-orders.controller.js';

/** Módulo ClientOrders: el pedido que un cliente envía desde el catálogo. Las órdenes las guarda `orders`. */
@Module({
  imports: [ClientAccountsModule, ProductsModule, OrdersModule],
  controllers: [ClientOrdersController],
  providers: [
    {
      provide: ClientOrdersService,
      inject: [ClientProfiles, ProductShelf, OrderIntake, OrdersLookup],
      useFactory: (
        profiles: ClientProfiles,
        products: ProductShelf,
        intake: OrderIntake,
        orders: OrdersLookup,
      ) => new ClientOrdersService(profiles, products, intake, orders),
    },
  ],
})
export class ClientOrdersModule {}
