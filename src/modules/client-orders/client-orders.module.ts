import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '../../common/mail/mailer.js';
import type { Env } from '../../config/env.js';
import { BillingModule, LabProfileService } from '../billing/index.js';
import {
  ClientAccountsModule,
  ClientProfiles,
} from '../client-accounts/index.js';
import { OrderIntake, OrdersLookup, OrdersModule } from '../orders/index.js';
import { ProductShelf, ProductsModule } from '../products/index.js';
import { ClientOrdersService } from './application/client-orders.service.js';
import {
  ClientOrdersController,
  TRANSFER_QR_PATH,
} from './client-orders.controller.js';

const logger = new Logger('ClientOrders');

/** Módulo ClientOrders: el pedido que un cliente envía desde el catálogo. Las órdenes las guarda `orders`. */
@Module({
  imports: [ClientAccountsModule, ProductsModule, OrdersModule, BillingModule],
  controllers: [ClientOrdersController],
  providers: [
    {
      provide: ClientOrdersService,
      inject: [
        ClientProfiles,
        ProductShelf,
        OrderIntake,
        OrdersLookup,
        LabProfileService,
        Mailer,
        ConfigService,
      ],
      useFactory: (
        profiles: ClientProfiles,
        products: ProductShelf,
        intake: OrderIntake,
        orders: OrdersLookup,
        lab: LabProfileService,
        mailer: Mailer,
        config: ConfigService<Env, true>,
      ) =>
        new ClientOrdersService(
          profiles,
          products,
          intake,
          orders,
          lab,
          mailer,
          `${config.get<string>('API_URL')}/api/${TRANSFER_QR_PATH}`,
          // Solo la causa: ni el correo del cliente ni su pedido van a los registros.
          (error) =>
            logger.error(
              `No salió el correo de un pedido: ${error instanceof Error ? error.name : 'desconocido'}`,
            ),
        ),
    },
  ],
})
export class ClientOrdersModule {}
