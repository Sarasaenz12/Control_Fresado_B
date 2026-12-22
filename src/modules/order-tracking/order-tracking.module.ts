import { Module } from '@nestjs/common';
import { OrderListing, OrdersLookup, OrdersModule } from '../orders/index.js';
import { ProductionLookup, ProductionModule } from '../production/index.js';
import {
  VerificationLookup,
  VerificationModule,
} from '../verification/index.js';
import { OrderTrackingService } from './application/order-tracking.service.js';
import { OrderTrackingController } from './order-tracking.controller.js';

/** Módulo OrderTracking: lee de los demás por su API pública y no tiene tablas propias. */
@Module({
  imports: [OrdersModule, ProductionModule, VerificationModule],
  controllers: [OrderTrackingController],
  providers: [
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
