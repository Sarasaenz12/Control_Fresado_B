import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DiscsModule } from '../discs/index.js';
import { OrdersModule } from '../orders/index.js';
import { VerificationModule } from '../verification/index.js';
import { FormLogService } from './application/form-log.service.js';
import {
  ExportQueue,
  ExportSource,
  FormLogWriter,
} from './application/ports.js';
import { FormLogController } from './form-log.controller.js';
import { FormLogScheduler } from './infrastructure/form-log-scheduler.js';
import { GoogleFormLogWriter } from './infrastructure/google-form-log-writer.js';
import { LookupExportSource } from './infrastructure/lookup-export-source.js';
import { PrismaExportQueue } from './infrastructure/prisma-export-queue.js';
import { UnconfiguredFormLogWriter } from './infrastructure/unconfigured-form-log-writer.js';

/** Módulo FormLog: salida de los fresados verificados a la hoja de Camila. Sin API pública para otros módulos. */
@Module({
  imports: [VerificationModule, OrdersModule, DiscsModule],
  controllers: [FormLogController],
  providers: [
    { provide: ExportSource, useClass: LookupExportSource },
    { provide: ExportQueue, useClass: PrismaExportQueue },
    {
      provide: FormLogWriter,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const sheetId = config.get('FORM_LOG_SHEET_ID', { infer: true });
        const clientEmail = config.get('GOOGLE_SERVICE_ACCOUNT_EMAIL', {
          infer: true,
        });
        const privateKey = config.get('GOOGLE_PRIVATE_KEY', { infer: true });
        // Sin hoja y credenciales no se intenta hablar con Google: la corrida avisa qué falta.
        return sheetId && clientEmail && privateKey
          ? new GoogleFormLogWriter({
              sheetId,
              clientEmail,
              privateKey,
              tab: config.get('FORM_LOG_TAB', { infer: true }),
            })
          : new UnconfiguredFormLogWriter();
      },
    },
    {
      provide: FormLogService,
      inject: [ExportSource, ExportQueue, FormLogWriter, ConfigService],
      useFactory: (
        source: ExportSource,
        queue: ExportQueue,
        writer: FormLogWriter,
        config: ConfigService<Env, true>,
      ) =>
        new FormLogService(
          source,
          queue,
          writer,
          config.get('LAB_TIMEZONE', { infer: true }),
          config.get('FORM_LOG_FROM', { infer: true }) ?? null,
        ),
    },
    {
      provide: FormLogScheduler,
      inject: [FormLogService, ConfigService],
      useFactory: (service: FormLogService, config: ConfigService<Env, true>) =>
        new FormLogScheduler(
          service,
          config.get('FORM_LOG_INTERVAL_SECONDS', { infer: true }),
          // Solo corre solo si la salida está configurada de punta a punta.
          Boolean(
            config.get('FORM_LOG_SHEET_ID', { infer: true }) &&
            config.get('FORM_LOG_FROM', { infer: true }),
          ),
        ),
    },
  ],
})
export class FormLogModule {}
