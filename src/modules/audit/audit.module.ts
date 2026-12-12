import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import type { Env } from '../../config/env.js';
import { AuditService } from './application/audit.service.js';
import { AuditRepository } from './application/ports.js';
import { AuditController } from './audit.controller.js';
import { AuditContextInterceptor } from './infrastructure/audit-context.interceptor.js';
import { PrismaAuditRepository } from './infrastructure/prisma-audit-repository.js';

/**
 * Módulo Audit. Su API pública es lo que exporta `index.ts`: `writeAudit` (la usan los repositorios de los demás
 * módulos dentro de su transacción) y las acciones. La consulta es el único endpoint.
 */
@Module({
  controllers: [AuditController],
  providers: [
    { provide: AuditRepository, useClass: PrismaAuditRepository },
    { provide: APP_INTERCEPTOR, useClass: AuditContextInterceptor },
    {
      provide: AuditService,
      inject: [AuditRepository, ConfigService],
      useFactory: (repo: AuditRepository, config: ConfigService<Env, true>) =>
        new AuditService(repo, config.get('LAB_TIMEZONE', { infer: true })),
    },
  ],
})
export class AuditModule {}
