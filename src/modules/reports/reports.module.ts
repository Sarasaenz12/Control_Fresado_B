import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DiscsModule } from '../discs/index.js';
import { OrdersModule } from '../orders/index.js';
import { VerificationModule } from '../verification/index.js';
import { ConsolidatedService } from './application/consolidated.service.js';
import { MillingSource } from './application/ports.js';
import { LookupMillingSource } from './infrastructure/lookup-milling-source.js';
import { ReportsController } from './reports.controller.js';

/** Módulo Reports: lee de los demás por su API pública y no tiene tablas propias. */
@Module({
  imports: [VerificationModule, OrdersModule, DiscsModule],
  controllers: [ReportsController],
  providers: [
    { provide: MillingSource, useClass: LookupMillingSource },
    {
      provide: ConsolidatedService,
      inject: [MillingSource, ConfigService],
      useFactory: (source: MillingSource, config: ConfigService<Env, true>) =>
        new ConsolidatedService(
          source,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
  ],
})
export class ReportsModule {}
