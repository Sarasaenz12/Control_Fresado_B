import { Module } from '@nestjs/common';
import {
  OrderEditing,
  OrderListing,
  OrderQuotes,
  OrdersLookup,
  OrdersModule,
} from '../orders/index.js';
import { ProductionLookup, ProductionModule } from '../production/index.js';
import {
  VerificationLookup,
  VerificationModule,
} from '../verification/index.js';
import { OrderEditingService } from './application/order-editing.service.js';
import { OrderTrackingService } from './application/order-tracking.service.js';
import { QuotingService } from './application/quoting.service.js';
import { OrderEditingController } from './order-editing.controller.js';
import { OrderTrackingController } from './order-tracking.controller.js';
import { QuotingController } from './quoting.controller.js';

/** Módulo OrderTracking: lee de los demás por su API pública y no tiene tablas propias. */
@Module({
  imports: [OrdersModule, ProductionModule, VerificationModule],
  exports: [QuotingService],
  controllers: [
    OrderTrackingController,
    OrderEditingController,
    QuotingController,
  ],
  providers: [
    {
      provide: OrderEditingService,
      inject: [
        OrdersLookup,
        OrderEditing,
        ProductionLookup,
        VerificationLookup,
      ],
      useFactory: (
        orders: OrdersLookup,
        editing: OrderEditing,
        production: ProductionLookup,
        verifications: VerificationLookup,
      ) => new OrderEditingService(orders, editing, production, verifications),
    },
    {
      provide: QuotingService,
      inject: [OrderQuotes, ProductionLookup],
      useFactory: (quotes: OrderQuotes, production: ProductionLookup) =>
        new QuotingService(quotes, production),
    },
    {
      provide: OrderTrackingService,
      inject: [
        OrdersLookup,
        OrderListing,
        ProductionLookup,
        VerificationLookup,
      ],
      useFactory: (
        orders: OrdersLookup,
        listing: OrderListing,
        production: ProductionLookup,
        verifications: VerificationLookup,
      ) => new OrderTrackingService(orders, listing, production, verifications),
    },
  ],
})
export class OrderTrackingModule {}
