import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DiscsModule } from '../discs/index.js';
import { InventoryModule } from '../inventory/index.js';
import { UsersModule } from '../users/index.js';
import { OrdersModule } from '../orders/index.js';
import { VerificationModule } from '../verification/index.js';
import { ConsolidatedService } from './application/consolidated.service.js';
import { ReportExportService } from './application/report-export.service.js';
import { WriteExcelExporter } from './infrastructure/write-excel-exporter.js';
import { InventoryReportsService } from './application/inventory-reports.service.js';
import {
  ExcelExporter,
  InventoryReportSource,
  MillingSource,
} from './application/ports.js';
import { LookupInventoryReportSource } from './infrastructure/lookup-inventory-report-source.js';
import { LookupMillingSource } from './infrastructure/lookup-milling-source.js';
import { ReportsController } from './reports.controller.js';

/** Módulo Reports: lee de los demás por su API pública y no tiene tablas propias. */
@Module({
  imports: [
    VerificationModule,
    OrdersModule,
    DiscsModule,
    InventoryModule,
    UsersModule,
  ],
  controllers: [ReportsController],
  providers: [
    { provide: MillingSource, useClass: LookupMillingSource },
    { provide: ExcelExporter, useClass: WriteExcelExporter },
    {
      provide: ReportExportService,
      inject: [
        ConsolidatedService,
        InventoryReportsService,
        ExcelExporter,
        ConfigService,
      ],
      useFactory: (
        consolidated: ConsolidatedService,
        inventory: InventoryReportsService,
        exporter: ExcelExporter,
        config: ConfigService<Env, true>,
      ) =>
        new ReportExportService(
          consolidated,
          inventory,
          exporter,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
    { provide: InventoryReportSource, useClass: LookupInventoryReportSource },
    {
      provide: InventoryReportsService,
      inject: [InventoryReportSource, ConfigService],
      useFactory: (
        source: InventoryReportSource,
        config: ConfigService<Env, true>,
      ) =>
        new InventoryReportsService(
          source,
          config.get('LAB_TIMEZONE', { infer: true }),
        ),
    },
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
