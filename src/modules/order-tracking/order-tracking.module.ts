import { Module } from '@nestjs/common';
import {
  OrderEditing,
  OrderListing,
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
import { OrderEditingController } from './order-editing.controller.js';
import { OrderTrackingController } from './order-tracking.controller.js';

/** Módulo OrderTracking: lee de los demás por su API pública y no tiene tablas propias. */
@Module({
  imports: [OrdersModule, ProductionModule, VerificationModule],
  controllers: [OrderTrackingController, OrderEditingController],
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
